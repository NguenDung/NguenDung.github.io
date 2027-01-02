---
title: "Cloud CTF — Azure Cloud Auditing: Managed Identities, RBAC & Key Vault Policies"
description: "Enforcing RBAC authorization and private endpoints for Azure Key Vault secrets — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-05-02"
slug: "cloudctf-azure-managed-identity-and-key-vault"
category: "Linux"
series: "cloudctf"
seriesOrder: 9
difficulty: "Intermediate"
tags: ["cloudctf", "cloud-security", "auth-bypass", "blue-team"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 6
---

Moving an application off static `.env` client secrets onto Azure Managed Identities solves secret rotation—right up until an SSRF vulnerability or container shell lets an attacker hit `169.254.169.254` and walk away with a bearer token whose Key Vault scope was left wide open. When a single compromised web worker can list and read every secret in a shared vault, the identity boundary failed at authorization and network isolation, not authentication.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## Inside Azure IMDS and Entra ID Token Claims

When a VM, App Service, or AKS node carries a System-Assigned or User-Assigned Managed Identity, workloads request short-lived Microsoft Entra ID OAuth2 tokens from the link-local **Instance Metadata Service (IMDS)** at `169.254.169.254`. On an Azure VM, traffic to `169.254.169.254` never leaves the hypervisor host—the local vSwitch routes it directly to the host agent, which fetches a signed JWT from Microsoft Entra ID on behalf of that VM's identity.

Azure IMDS enforces `Metadata: true` in the HTTP request headers and rejects requests containing `X-Forwarded-For`, blocking simple blind SSRF bugs or open reverse proxies that cannot forge headers. However, header-injection SSRF, LFI-to-RCE, or command execution inside a container sharing the host network namespace still mints valid bearer tokens directly from the local endpoint:

```text
  [ App / SSRF ] ---> HTTP GET 169.254.169.254 (Metadata: true) ---> [ Azure Host IMDS ]
                                                                             |
                                                                             v (Entra JWT: oid, xms_mirid)
  [ Azure Key Vault ] <--- Private Endpoint (*.privatelink.vaultcore.azure.net)
         |
         +--> Check: 1. Network ACL / Public Access Disabled?
         +--> Check: 2. RBAC DataAction (secrets/getSecret) on exact Secret ID?
```

In an authorized lab or audit session on a host, request a token scoped to Azure Key Vault (`https://vault.azure.net`) and decode the JWT payload locally to see exactly what identity claims Key Vault evaluates:

```bash
# Request a Key Vault access token from Azure IMDS
TOKEN=$(curl -s -H "Metadata: true" \
  "http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https://vault.azure.net" \
  | jq -r '.access_token')

# Decode JWT claims locally (aud, oid, tid, exp, and ARM resource path xms_mirid)
echo "$TOKEN" | cut -d. -f2 | tr '_-' '/+' | awk '{ while (length($0) % 4 != 0) $0 = $0 "="; print }' | base64 -d | jq '{aud, oid, tid, xms_mirid, exp}'
```

Pay close attention to two claims: `oid` is the Service Principal Object ID inside Microsoft Entra ID, and `xms_mirid` identifies the underlying ARM resource (either the VM itself for System-Assigned identities, or the standalone `/providers/Microsoft.ManagedIdentity/userAssignedIdentities/...` resource). Every Key Vault authorization audit starts by mapping that `oid` to its effective permissions.

---

## Vault Access Policies vs. Azure RBAC: Where Least Privilege Breaks

Azure Key Vault supports two mutually exclusive authorization planes:

1. **Legacy Vault Access Policies:** Permissions (`Get`, `List`, `Set`, `Delete`) apply flatly across the **entire vault**. Even if a billing service only needs one webhook signing key, an Access Policy grants it read access to every database password and TLS certificate stored in that vault.
2. **Azure RBAC (`enableRbacAuthorization: true`):** Separates Control Plane actions (`Microsoft.KeyVault/vaults/write`) from Data Plane actions (`Microsoft.KeyVault/vaults/secrets/getSecret/action`) and supports assigning roles down to an **individual secret, key, or certificate**.

Audit both the vault configuration and the Managed Identity's inherited roles using the Azure CLI:

```bash
VAULT="kv-prod-payments-01"
RG="rg-payments-prod"

# 1. Inspect authorization mode, purge protection, and network firewall settings
az keyvault show --name "$VAULT" --resource-group "$RG" \
  --query "{rbac:properties.enableRbacAuthorization,
           softDelete:properties.enableSoftDelete,
           purgeProtection:properties.enablePurgeProtection,
           publicAccess:properties.publicNetworkAccess,
           defaultAction:properties.networkAcls.defaultAction}" -o table

# 2. List both direct and inherited RBAC assignments for the identity OID
IDENTITY_OID="7f8c2a11-4b3e-4d9a-9c10-1234567890ab"
az role assignment list --assignee "$IDENTITY_OID" --include-inherited --all \
  --query "[].{Role:roleDefinitionName, Scope:scope}" -o table
```

Notice `--include-inherited`: a Managed Identity rarely receives excess permissions directly on the vault; more often it inherits `Contributor` or `Owner` at the Resource Group or Subscription level. Watch out for a classic Azure RBAC nuance too—built-in `Contributor` *cannot* read Key Vault secrets directly under RBAC (`enableRbacAuthorization: true`), whereas `Owner`, `User Access Administrator`, or `Key Vault Administrator` can grant themselves `Key Vault Secrets User` via `Microsoft.Authorization/roleAssignments/write`, and `Contributor` on a VM with a Managed Identity can execute commands on that VM via Run Command to steal its IMDS token.

---

## Hardening Key Vault with Scoped RBAC and Private Link

Durable Key Vault hardening combines three layers: **Azure RBAC** scoped to the exact secret resource, **Purge Protection** to stop ransomware-style secret deletion, and **Private Link** with public access turned off so even an exfiltrated IMDS JWT cannot reach the vault from an attacker's workstation outside the VNet:

```bicep
resource keyVault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: 'kv-prod-payments-01'
  location: resourceGroup().location
  properties: {
    sku: { family: 'A', name: 'standard' }
    tenantId: subscription().tenantId
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 90
    enablePurgeProtection: true
    publicNetworkAccess: 'Disabled'
    networkAcls: {
      bypass: 'AzureServices'
      defaultAction: 'Deny'
    }
  }
}

// Built-in role: Key Vault Secrets User (DataAction: secrets/getSecret/action only)
var kvSecretsUserRoleId = '4633458b-17de-408a-b874-0445c86b69e6'

resource specificSecret 'Microsoft.KeyVault/vaults/secrets@2023-07-01' existing = {
  parent: keyVault
  name: 'stripe-webhook-secret'
}

resource appSecretReader 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(specificSecret.id, appIdentityPrincipalId, kvSecretsUserRoleId)
  scope: specificSecret
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', kvSecretsUserRoleId)
    principalId: appIdentityPrincipalId
    principalType: 'ServicePrincipal'
  }
}
```

Two real-world deployment gotchas catch teams off guard when enabling `publicNetworkAccess: 'Disabled'` and migrating onto RBAC:

- **Private DNS Zone split-horizon:** Workloads inside the VNet still call `https://kv-prod-payments-01.vault.azure.net`. Without a `privatelink.vaultcore.azure.net` Private DNS Zone linked to the VNet (creating a CNAME to the Private Endpoint's private `10.x` IP), clients resolve the public Azure VIP and immediately hit `403 PublicNetworkAccessIsDisabled`.
- **The `bypass: 'AzureServices'` caveat:** Setting `bypass: 'AzureServices'` allows trusted first-party Azure control-plane services (like Disk Encryption or App Service certificate sync) even when `defaultAction: 'Deny'` is active—keep `publicNetworkAccess: 'Disabled'` when using Private Endpoints unless a specific Azure service requires the bypass, and never rely on `networkAcls` alone without RBAC scoping.
- **RBAC propagation lag and token caching:** Newly assigned Key Vault RBAC roles can take up to several minutes to propagate globally across Key Vault data-plane frontends, and existing Entra JWTs cached in IMDS or application SDKs remain valid until `exp` (typically 24 hours for IMDS Managed Identity tokens!). Even after revoking a role assignment, wait out token expiry or disable the compromised Managed Identity immediately during an active incident.
- **Soft-delete recovery traps:** Because `enableSoftDelete` is mandatory on modern vaults and `enablePurgeProtection: true` blocks permanent destruction during the 90-day retention window, secret name collisions happen if you delete and recreate a vault without either recovering or respecting the retention policy.

---

## Hunting Secret Enumeration in Azure Monitor

Even with tight RBAC, stream Key Vault `AuditEvent` logs to a Log Analytics Workspace and hunt for `SecretList` calls (a classic reconnaissance step before pulling every secret), `Forbidden` bursts, or requests arriving from outside your VNet Private Endpoint subnet:

```kql
AzureDiagnostics
| where ResourceProvider == "MICROSOFT.KEYVAULT"
| where OperationName in ("SecretGet", "SecretList", "VaultGet")
| summarize RequestCount = count(), DistinctSecrets = dcount(id_s)
  by CallerIPAddress, identity_claim_oid_g, OperationName, ResultType, bin(TimeGenerated, 15m)
| where OperationName == "SecretList" or ResultType == "Forbidden" or DistinctSecrets > 5
| order by TimeGenerated desc
```

Notice that `SecretGet` on a specific secret requires `secrets/getSecret/action`, whereas listing names requires `secrets/readMetadata/action`—a role like `Key Vault Secrets User` grants both, so flagging unexpected `SecretList` spikes in KQL gives early warning of automated credential harvesting.

---

## Cloud Audit & Hardening Checklist

- **Use dedicated User-Assigned Identities per service:** Never share a single System-Assigned VM identity across unrelated containers or App Services on the same host.
- **Enforce RBAC via Azure Policy:** Assign the built-in policy *"Azure Key Vault should use RBAC permission model"* in `Deny` mode on new subscriptions so legacy vault policies cannot slip back in.
- **Prefer AKS Workload Identity over host IMDS:** In Kubernetes on Azure, pair `Workload Identity` (OIDC token exchange) with network policies blocking pod egress to `169.254.169.254` so pods cannot impersonate the underlying VM node identity.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)

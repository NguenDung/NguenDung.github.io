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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 💙☄️ Azure Managed Identities remove hardcoded client secrets from VMs and App Services, which is awesome — until an SSRF vulnerability or overly broad Key Vault Access Policy turns the Instance Metadata Service (IMDS) into a skeleton key. Let's walk through auditing Managed Identities, migrating vaults to **Azure RBAC**, and locking down private network boundaries.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Anatomy of an Azure Managed Identity & IMDS Boundary

When a VM, AKS pod, or Function App has a System-Assigned or User-Assigned Managed Identity, workloads fetch short-lived Microsoft Entra ID (Azure AD) OAuth2 tokens from the link-local **IMDS endpoint** (`169.254.169.254`). Unlike legacy metadata services, Azure IMDS requires the HTTP header `Metadata: true`, which blocks naive blind SSRF vectors that cannot inject custom headers—though full header-control SSRF, LFI/RCE, or host-level compromise still reaches it immediately.

In an authorized lab or audit shell on the host, you can inspect the exact token issued for Azure Key Vault (`https://vault.azure.net`) and decode its claims:

```bash
# Request a Key Vault access token from Azure IMDS
TOKEN=$(curl -s -H "Metadata: true" \
  "http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https://vault.azure.net" \
  | jq -r '.access_token')

# Decode the JWT payload locally to inspect oid, tid, and xms_mirid
echo "$TOKEN" | cut -d. -f2 | tr '_-' '/+' | awk '{ while (length($0) % 4 != 0) $0 = $0 "="; print }' | base64 -d | jq '{aud, oid, tid, xms_mirid}'
```

Look closely at `oid` (the Entra Service Principal Object ID) and `xms_mirid` (the ARM resource ID of the VM or User-Assigned Identity). Every Key Vault audit starts by mapping that `oid` to its actual permissions.

---

## Auditing Role Assignments and Legacy Vault Access Policies

Azure Key Vault supports two mutually exclusive permission models:

1. **Legacy Vault Access Policies:** Permissions are assigned flatly at the **entire vault** level (`Get`, `List`, `Set`, `Delete` across *all* secrets). If a single microservice needs one API key, a legacy access policy grants it read access to every secret in that vault.
2. **Azure RBAC (`enableRbacAuthorization: true`):** Permissions are governed by standard IAM role assignments and can be scoped down to an **individual secret, key, or certificate** rather than the whole vault.

Use the Azure CLI to audit a vault's authorization model, network exposure, and assigned roles:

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

# 2. Check RBAC assignments for the audited Managed Identity Object ID
IDENTITY_OID="7f8c2a11-4b3e-4d9a-9c10-1234567890ab"
az role assignment list --assignee "$IDENTITY_OID" --all \
  --query "[].{Role:roleDefinitionName, Scope:scope}" -o table
```

Red flags during Cloud CTF reviews include `rbac: false` (legacy vault-wide policies), `publicAccess: Enabled` with `defaultAction: Allow`, `purgeProtection: false` (allowing permanent secret destruction), or Managed Identities holding `Contributor` or `Key Vault Administrator` where only `Key Vault Secrets User` is required.

---

## Migrating to Key Vault RBAC and Private Endpoints

The durable fix pairs **Azure RBAC** (scoped to the specific secret resource ID when possible) with **Private Link** (`publicNetworkAccess: 'Disabled'`) so even a leaked Managed Identity token cannot query the vault over the public internet:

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

// Least-privilege built-in role: Key Vault Secrets User (read secret values only)
var kvSecretsUserRoleId = '4633458b-17de-408a-b874-0445c86b69e6'

resource appSecretReader 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVault.id, appIdentityPrincipalId, kvSecretsUserRoleId)
  scope: keyVault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', kvSecretsUserRoleId)
    principalId: appIdentityPrincipalId
    principalType: 'ServicePrincipal'
  }
}
```

When multiple apps share one vault, attach the `roleAssignments` scope directly to a specific `Microsoft.KeyVault/vaults/secrets` child resource rather than the parent `keyVault` so lateral access between services is impossible.

---

## Hunting Anomalous Secret Access with KQL

Enable Key Vault Diagnostic Settings streaming `AuditEvent` logs to a Log Analytics Workspace, then alert on unexpected caller IPs or `SecretList` enumeration bursts:

```kql
AzureDiagnostics
| where ResourceProvider == "MICROSOFT.KEYVAULT"
| where OperationName in ("SecretGet", "SecretList", "VaultGet")
| summarize RequestCount = count(), DistinctSecrets = dcount(id_s)
  by CallerIPAddress, identity_claim_oid_g, OperationName, ResultType, bin(TimeGenerated, 15m)
| where OperationName == "SecretList" or ResultType == "Forbidden" or DistinctSecrets > 5
| order by TimeGenerated desc
```

---

## Hardening Summary for Azure Workloads

- **Prefer User-Assigned Identities per workload tier:** Avoid sharing one System-Assigned identity across multi-tenant apps on the same host.
- **Disable public vault access:** Require Private Endpoints (`*.privatelink.vaultcore.azure.net`) and verify `defaultAction: Deny`.
- **Enforce `enableRbacAuthorization: true` via Azure Policy:** Automatically flag or deny deployment of legacy access-policy vaults across subscriptions.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)

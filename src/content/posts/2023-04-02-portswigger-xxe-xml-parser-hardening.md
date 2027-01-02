---
title: "PortSwigger Academy — Hardening XML Parsers Against XXE"
description: "How Document Type Definitions (DTDs) and external XML entities work in legacy parsers and how to disable external entity resolution across Java, Python, and .NET."
pubDate: "2023-04-05"
slug: "portswigger-xxe-xml-parser-hardening"
category: "Web"
series: "portswigger"
seriesOrder: 3
difficulty: "Intermediate"
tags: ["portswigger", "web", "xxe", "api-security", "burp-suite", "sql-injection"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — Hardening XML Parsers Against XXE**, examining why XML 1.0 Document Type Definitions (DTDs) introduce filesystem and SSRF exposure—and how to lock down parsers across Java, Python, and .NET.

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## Why DTDs Expand the Attack Surface

XML is more than a passive data format like JSON: the XML 1.0 specification includes a preprocessing layer called the **Document Type Definition (`<!DOCTYPE ...>`)**. Inside a DTD, documents can declare:

- **General entities (`&name;`):** Macros expanded anywhere inside element text or attributes.
- **Parameter entities (`%name;`):** Macros expanded inside the DTD itself, often used in blind out-of-band diagnostics.
- **External entities (`SYSTEM` / `PUBLIC`):** Directives instructing the parser to fetch a URI—such as `file:///...` or `https://...`—and substitute the retrieved contents into the parsed DOM tree.

Because entity resolution happens *inside the XML parser before application validation runs*, an endpoint that never echoes XML back in its HTTP response can still trigger outbound network lookups or CPU/memory exhaustion (such as the Billion Laughs recursive entity expansion DoS).

---

## Hidden XML Surfaces Beyond SOAP Endpoints

Even teams that migrate core APIs to JSON often leave XML parsers exposed in secondary features:

- **SVG image uploads** (`image/svg+xml` parsed by rasterizers or thumbnail workers)
- **Office document imports** (`.docx`, `.xlsx`, `.pptx` are ZIP archives containing XML parts)
- **SAML assertions, RSS/Atom feeds, and PDF rendering pipelines**

In a benign document, the payload contains only elements and text. Once a parser permits `<!DOCTYPE>`, it processes entity definitions automatically:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE stockCheck [
  <!ENTITY localRef "standard-SKU-104">
]>
<stockCheck>
  <productId>&localRef;</productId>
  <storeId>1</storeId>
</stockCheck>
```

Trying to block dangerous `SYSTEM` keywords with regex filters fails quickly because parsers accept UTF-16 encodings, `PUBLIC` identifiers, `XInclude` tags, or external DTD subsets. The only durable fix is **disabling DTDs and external entity resolution at the parser API level**.

---

## Hardening Parsers Across Java, Python, and .NET

### Java (`DocumentBuilderFactory`)

Java's default `DocumentBuilderFactory` historically permitted DTDs and external entities. Explicitly enable OWASP-recommended JAXP security features before instantiating any `DocumentBuilder`:

```java
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;

public class SafeXmlLoader {
    public static DocumentBuilder createSafeBuilder() throws Exception {
        DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
        dbf.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        dbf.setFeature("http://xml.org/sax/features/external-general-entities", false);
        dbf.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        dbf.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
        dbf.setXIncludeAware(false);
        dbf.setExpandEntityReferences(false);
        return dbf.newDocumentBuilder();
    }
}
```

### Python (`defusedxml`) & .NET (`XmlReaderSettings`)

Python's built-in `xml.etree.ElementTree` and `lxml` require care because standard parsers remain vulnerable to entity expansion attacks. Drop in `defusedxml` so DTDs, external entities, and billion-laughs bombs are rejected by default:

```python
import defusedxml.ElementTree as SafeET
from defusedxml.common import DefusedXmlException

def parse_order_xml(raw_xml: bytes) -> dict[str, str]:
    try:
        root = SafeET.fromstring(raw_xml, forbid_dtd=True, forbid_entities=True)
    except DefusedXmlException as exc:
        raise ValueError(f"Rejected unsafe XML payload: {exc}") from exc

    return {child.tag: (child.text or "").strip() for child in root}
```

In **.NET**, configure `XmlReaderSettings` with `DtdProcessing.Prohibit` and nullify `XmlResolver` (`XmlResolver = null`) so older framework versions never resolve external URIs:

```csharp
using System.Xml;

public static XmlReader CreateSafeXmlReader(Stream input)
{
    var settings = new XmlReaderSettings
    {
        DtdProcessing = DtdProcessing.Prohibit,
        XmlResolver = null,
        MaxCharactersFromEntities = 0,
        MaxCharactersInDocument = 1_048_576
    };
    return XmlReader.Create(input, settings);
}
```

Notice that setting `MaxCharactersInDocument` alongside `DtdProcessing.Prohibit` also bounds memory usage against oversized XML streams—something equally important when parsing untrusted uploads in background workers.

---

## Verifying Rejection in Automated Tests

Every service that ingests XML, SVG, or DOCX should include a negative regression test confirming that any `<!DOCTYPE>` header fails closed with a clean error rather than attempting resolution or hanging on nested entities:

```python
import pytest

def test_doctype_payload_is_rejected():
    payload = b'<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY x "1">]><root>&x;</root>'
    with pytest.raises(ValueError, match="Rejected unsafe XML payload"):
        parse_order_xml(payload)
```

---

## Production Hardening Checklist

- **Prefer JSON or Protobuf** for new API contracts whenever XML is not mandated by legacy standards.
- **Forbid `<!DOCTYPE>` completely** via parser flags (`disallow-doctype-decl`, `defusedxml`, `DtdProcessing.Prohibit`) rather than regex denylists.
- **Audit indirect XML consumers** including SVG sanitizers, `Apache POI` / `openpyxl` parsers, and SAML libraries.
- **Restrict container egress** with Kubernetes `NetworkPolicy` or firewall rules so parser workers cannot reach internal metadata IPs (`169.254.169.254`) or arbitrary external hosts.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)

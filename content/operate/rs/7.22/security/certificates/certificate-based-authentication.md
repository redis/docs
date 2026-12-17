---
Title: Certificate-based authentication
alwaysopen: false
categories:
- docs
- operate
- rs
description: Certificate-based authentication allows secure, passwordless access to the REST API and databases.
linkTitle: Certificate-based authentication 
weight: 70
url: '/operate/rs/7.22/security/certificates/certificate-based-authentication/'
---

You can set up certificate-based authentication for specific users to enable secure, passwordless access to the Redis Enterprise Software [REST API](/content/operate/rs/7.22/references/rest-api/_index.md) and databases.

## Set up certificate-based authentication

To set up certificate-based authentication:

1. [Add the `mtls_trusted_ca` certificate.](#add-cert) 

1. [Configure cluster settings.](#config-cluster)

1. If you want to enable certificate-based authentication for databases, you must [enable mutual TLS for the relevant databases](#enable-mtls-dbs). Otherwise, you can skip this step.

1. [Create certificate auth_method users.](#create-cert-users)

### Add mtls_trusted_ca certificate {#add-cert}

To add a trusted CA certificate `mtls_trusted_ca` to the cluster, use an [update cluster certificates](/content/operate/rs/7.22/references/rest-api/requests/cluster/certificates/_index.md) request.

For Redis Enterprise Software versions 7.22.2 and later, use:

```sh
PUT /v1/cluster/certificates
{
  "certificates": [
    {
      "name": "mtls_trusted_ca",
      "certificate": "<content of certificate PEM file>"
    }
  ]
}
```

For Redis Enterprise Software versions 7.22.0 and earlier, use:

```sh
PUT /v1/cluster/update_cert
{
  "name": "mtls_trusted_ca",
  "certificate": "<content of certificate PEM file>"
}
```

### Configure cluster settings {#config-cluster}

[Update cluster settings](/content/operate/rs/7.22/references/rest-api/requests/cluster/_index.md#put-cluster) with mutual TLS configuration.

For certificate validation by Subject Alternative Name (SAN), use:

```sh
PUT /v1/cluster
{
  "mtls_certificate_authentication": true,
  "mtls_client_cert_subject_validation_type": "san_cn",
  "mtls_authorized_subjects": [{
    "CN": "<Common Name>"
  }]
}
```

For certificate validation by full Subject Name, use:

```sh
PUT /v1/cluster
{
  "mtls_certificate_authentication": true,
  "mtls_client_cert_subject_validation_type": "full_subject",
  "mtls_authorized_subjects": [{
    "CN": "<Common Name>",
    "OU": [<array of Organizational Unit strings>],
    "O": "<Organization>",
    "C": "<2-letter country code>",
    "L": "<Locality (city)>",
    "ST": "<State/Province>"
  }]
}
```

Replace the placeholder values `<>` with your client certificate's subject values.

### Enable mutual TLS for databases {#enable-mtls-dbs}

Before you can connect to a database using certificate-based authentication, you must enable mutual TLS (mTLS). See [Enable TLS](/content/operate/rs/7.22/security/encryption/tls/enable-tls.md) for detailed instructions.

### Create certificate auth_method users {#create-cert-users}

When you [create new users](/content/operate/rs/7.22/references/rest-api/requests/users/_index.md#post-user), include `"auth_method": "certificate"` and `certificate_subject_line` in the request body:

```sh
POST /v1/users
{
  "auth_method": "certificate",
  "certificate_subject_line": "CN=<Common Name>,OU=<Organizational Unit>,O=<Organization>,L=<Locality>,ST=<State/Province>,C=<Country>"
}
```

Replace the placeholder values `<>` with your client certificate's subject values. This example uses the attribute order for REST API requests. Database connections require a different order.

> [!NOTE]
> The `certificate_subject_line` must:
>
> - Use [RFC 2253](https://www.rfc-editor.org/rfc/rfc2253) syntax: comma-separated `attribute=value` pairs.
>
> - List the attributes in the order required for the connection the user authenticates:
>
>   - For REST API requests, list the attributes in reverse order, starting with the Common Name (`CN`), so the value exactly matches the certificate's RFC 2253 subject. For example: `CN=<Common Name>,OU=<Organizational Unit>,O=<Organization>,L=<Locality>,ST=<State/Province>,C=<Country>`. To print this value, run `openssl x509 -in <client-certificate>.pem -noout -subject -nameopt RFC2253` and remove the leading `subject=` and any space after it.
>
>   - For database connections, list the attributes in the order that `openssl x509 -in <client-certificate>.pem -noout -subject` prints by default. For example: `C=<Country>,ST=<State/Province>,L=<Locality>,O=<Organization>,OU=<Organizational Unit>,CN=<Common Name>`.
>
> - Not contain spaces after the commas that separate attributes.
>
> - Contain the same attributes and values as the certificate's subject.
>
> - Contain only one Organizational Unit (`OU`) value.

## Authenticate REST API requests

To use the REST API with certificate-based authentication, you must provide a client certificate, signed by the trusted CA `mtls_trusted_ca`, and a private key.

The following example uses [cURL](https://curl.se/) to send a [REST API request](/content/operate/rs/7.22/references/rest-api/requests/_index.md):

```sh
curl --request <METHOD> --url https://<hostname-or-IP-address>:9443/<API-version>/<API-path> --cert client.pem --key client.key
```

## Authenticate database connections

To connect to a database with certificate-based authentication, you must provide a client certificate, signed by a trusted CA, and a private key. The client certificate must either be one you previously added to the database to [enable mutual TLS](/content/operate/rs/7.22/security/encryption/tls/enable-tls.md#enable-mutual-tls) (`authentication_ssl_client_certs` in the REST API), or be signed by one of these certificates.

The following example shows how to connect to a Redis database with [`redis-cli`](/content/operate/rs/7.22/references/cli-utilities/redis-cli/_index.md):

```sh
redis-cli -h <hostname-or-IP-address> -p <port> --tls --cacert <redis_cert>.pem --cert redis_user.crt --key redis_user_private.key
```

## Limitations

- Certificate-based authentication is not implemented for the Cluster Manager UI.

- REST API requests and database connections require different attribute orders in `certificate_subject_line`. If the certificate subject has more than one attribute, a certificate-based user can authenticate either REST API requests or database connections, not both.
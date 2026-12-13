### Internal

- The cross-repo check now covers the API surface: sync client routes against the sync server, each peer's openapi against the routes it serves, request body keys and response fields against the openapi schemas, mapped error keys against the documented ones, and the composite-signature construction of the entitlement token against the managed signer.

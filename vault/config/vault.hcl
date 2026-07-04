ui = true

listener "tcp" {
  address     = "0.0.0.0:8200"
  tls_disable = 1          # TLS géré par Nginx en frontal
}

storage "file" {
  path = "/vault/data"
}

# Durée maximale des tokens (sessions)
max_lease_ttl         = "768h"   # 32 jours
default_lease_ttl     = "168h"   # 7 jours

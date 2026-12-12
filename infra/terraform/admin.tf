# The back-office API as a function of its own (docs/specs/BO-backoffice.md,
# BO-R2): the public `api` function gets no admin route and no admin setting.
# Code: functions/admin/handler.ts, built by `npm run build:functions`.
#
# The address is public, but every request needs a valid Cloudflare Access
# token. Until the admin_* variables are set, the function answers 500.

locals {
  # ADMIN_AUTH is left unset on purpose: it defaults to the Access check, and the
  # mock login is refused outside local anyway (lib/server/admin/config.ts).
  admin_env = {
    for key, value in {
      APP_ENV              = local.app_env
      ACCESS_TEAM_DOMAIN   = var.admin_access_team_domain
      ACCESS_AUD           = var.admin_access_audience
      ADMIN_ALLOWED_ORIGIN = var.admin_allowed_origin
      DATABASE_POOL_MAX    = "2"
      # The shipped email, with the same settings as the shop's emails. With
      # "emailjs" no customer can be reached: the screens say it did not go out.
      EMAIL_TRANSPORT = var.email_transport
      SMTP_HOST       = var.smtp_host
      SMTP_PORT       = tostring(var.smtp_port)
      SMTP_SECURE     = tostring(var.smtp_secure)
      EMAIL_FROM      = var.email_from
      # Labels (BO-R26): off unless admin_labels is true, and then the Mondial
      # Relay values below must all be set (the function refuses to start otherwise).
      ADMIN_LABELS                     = var.admin_labels ? "true" : ""
      MONDIAL_RELAY_ENSEIGNE           = var.mondial_relay_enseigne
      MONDIAL_RELAY_MARQUE             = var.mondial_relay_marque
      MONDIAL_RELAY_SENDER_NAME        = var.mondial_relay_sender_name
      MONDIAL_RELAY_SENDER_ADDRESS     = var.mondial_relay_sender_address
      MONDIAL_RELAY_SENDER_POSTAL_CODE = var.mondial_relay_sender_postal_code
      MONDIAL_RELAY_SENDER_CITY        = var.mondial_relay_sender_city
      MONDIAL_RELAY_SENDER_COUNTRY     = var.mondial_relay_sender_country
      MONDIAL_RELAY_SENDER_PHONE       = var.mondial_relay_sender_phone
    } : key => value if value != ""
  }

  admin_secrets = {
    for key, value in {
      DATABASE_URL = var.database_url
      SMTP_USER    = var.smtp_user
      SMTP_PASS    = var.smtp_pass
      # Signs every Mondial Relay request: a secret of this function only.
      MONDIAL_RELAY_PRIVATE_KEY = var.mondial_relay_private_key
    } : key => value if value != ""
  }
}

data "archive_file" "admin" {
  type        = "zip"
  source_file = "${path.module}/../../functions/dist/admin/handler.js"
  output_path = "${path.module}/.build/admin-${var.environment}.zip"
}

resource "scaleway_function" "admin" {
  namespace_id = scaleway_function_namespace.backend.id
  name         = "admin"
  runtime      = "node24"
  handler      = "handler.handle"
  privacy      = "public"
  http_option  = "redirected"
  zip_file     = data.archive_file.admin.output_path
  zip_hash     = data.archive_file.admin.output_sha256
  deploy       = true
  min_scale    = 0
  # A few partners: one instance is plenty, two cover a redeploy.
  max_scale    = 2
  memory_limit = 256
  timeout      = 30

  environment_variables = local.admin_env

  secret_environment_variables = local.admin_secrets
}

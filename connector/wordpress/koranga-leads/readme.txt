=== Koranga Leads Connector ===
Contributors: koranga
Requires at least: 5.8
Tested up to: 7.1
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later

Sends Elementor Pro form submissions and WhatsApp link clicks to the Koranga leads panel.

== Description ==

* Every successful Elementor Pro form submission is forwarded with all its fields, the page, UTM tags, gclid, device and time.
  The plugin only listens after Elementor has finished; it does not change forms, e-mails, CRM integrations or the design.
* Clicks on WhatsApp links (wa.me, api.whatsapp.com, web.whatsapp.com, whatsapp://) are counted with the same attribution.
* Campaign attribution (UTM, gclid, first landing page, external referrer) is kept in a first-party cookie for 90 days,
  so a lead sent a few pages after the ad click still carries its campaign.
* Nothing is lost when the panel is unreachable: events wait in a local queue and are retried with back-off for 14 days.
  The panel ignores duplicates, so retries never double a lead.
* The e-mails the form already sends (Elementor "Email" actions) are reported to the panel, which does not e-mail the same
  addresses again.
* Test traffic: open any page with ?klc_test=1 and the leads/clicks from that browser for the next 24 hours are marked as tests.

== Setup ==

Settings → Koranga Leads: the panel address and the API key from the agency. "Test connection" checks both.
Optionally put them in wp-config.php instead:

    define('KORANGA_LEADS_URL', 'https://...');
    define('KORANGA_LEADS_KEY', 'klh_...');

Administrators can also configure it over REST: POST /wp-json/koranga-leads/v1/settings {panel_url, api_key, track_whatsapp},
GET /wp-json/koranga-leads/v1/status, POST /wp-json/koranga-leads/v1/action {do: ping|flush|test|cache}.

== Changelog ==

= 1.0.0 =
* First release.

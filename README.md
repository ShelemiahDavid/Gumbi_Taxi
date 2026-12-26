# Gumbi Taxi's — Harare

Live website: https://gumbi-taxi-zw.pages.dev

Repository: https://github.com/ShelemiahDavid/Gumbi_Taxi

## Website source
The complete single-file website is stored in `site.html.gz.b64` as gzip-compressed Base64 to preserve the original 40 KB HTML source through the repository upload workflow.

To restore the editable website source locally:

```bash
base64 -d site.html.gz.b64 | gzip -d > index.html
```

The deployed Cloudflare Pages site was uploaded directly from this source. The current Pages project is a Direct Upload project; pushing to GitHub does not automatically redeploy it. After editing the restored `index.html`, redeploy the site through Cloudflare Pages or ask me to publish the updated version.

## Booking
The booking form opens WhatsApp with the pickup, destination, date and time prefilled. The contact number configured in the site is +263 77 374 3577.

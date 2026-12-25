# Gumbi Taxi's — Harare

A responsive, static taxi-booking website for Gumbi Taxi's.

## Project structure

- `index.html` — complete website, styles, animations and booking interaction.

## Run locally

Open `index.html` in a browser. No build step or package installation is required.

## Booking flow

The booking form opens WhatsApp at `+263 77 374 3577` with the rider's trip details pre-filled. The driver must reply to confirm the booking; submitting the form does not create a confirmed reservation or store customer data on a server.

## Deploy with Cloudflare Pages

Connect the GitHub repository `ShelemiahDavid/Gumbi_Taxi` to Cloudflare Pages:

- Production branch: `main`
- Build command: leave blank
- Build output directory: `/` (repository root)
- Entry file: `index.html`

No environment variables are required for this static version.

## Before going live

Confirm all business details with the owner, especially fare estimates, journey times, testimonials and review permissions, driver biography, service availability and contact number. The current content carries over details supplied in the Claude design and has not been independently verified.

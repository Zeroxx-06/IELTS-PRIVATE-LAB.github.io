# DEPLOYMENT — IELTS LAB — PRIVATE EDITION

> **Status: stub.** This document is completed in **Stage 13 (Deployment)**, which configures the production environment and the Cloudflare Pages deployment. It will be written when deployment is actually configured — not before.

## What is true today (Stage 1)

- There is no deployment configuration, no hosting setup, and no production environment. The app runs locally with `npm run dev` and builds with `npm run build`.
- The private GitHub repository (Step 9 of docs/SETUP.md) exists only so Stage 13 has a source to deploy from.

## What Stage 13 will document

- Cloudflare Pages project setup and build configuration.
- Production environment variables (publishable key only) and how they are set safely.
- Custom domain, caching and rollback notes for a private, invitation-only platform.

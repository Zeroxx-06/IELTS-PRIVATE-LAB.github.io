# DATABASE — IELTS LAB — PRIVATE EDITION

> **Status: stub.** This document is completed in **Stage 2 (Database & Security)**, which creates the SQL migrations, all tables, indexes and Row Level Security policies. It will be written with real, executed migration details — not before.

## What is true today (Stage 1)

- No database tables, no SQL migrations, no RLS policies, and no storage buckets exist. The application deliberately contains none of them.
- The app only performs a connectivity health check (`GET {supabaseUrl}/auth/v1/health`) against the configured Supabase project.
- Nothing in this stage reads or writes student data, and nothing meaningful is stored in the browser.

## What Stage 2 will document

- The full schema (all 24 tables), with the executed migration files.
- Row Level Security policy design for the owner and invited-friends model.
- Indexing and integrity decisions.

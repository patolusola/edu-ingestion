# edu-ingestion

The ingestion layer of a platform that helps government secondary schools spot struggling students early.

Teachers record **attendance** (morning and afternoon registers), **results** and **class rosters**, either by typing them in or by photographing their paper sheets. Photos are read by Gemini and checked by the teacher. Confirmed records are exported as JSONL files to a landing bucket, where the data engineering pipeline (BigQuery + dbt) takes over.

## What this repo covers

- Offline-first React PWA for teachers and school admins
- Digital entry and photo upload for every input
- Gemini extraction matched against the class roster, with a teacher review step
- JSONL export following a versioned data contract

## Stack

TypeScript · React (Vite) · Firebase Auth · Firestore · Gemini · S3 for now, Google Cloud Storage later

## Repo layout

```
apps/
  web/          React PWA (teacher and admin app)
  api/          Node service: upload URLs, extraction, export (coming)
packages/
  shared/       Data contract (Zod schemas) and storage adapter interface
```

## Getting started

```bash
npm install
npm run dev:web
```

Copy `.env.example` to `.env` and fill in values. Never commit `.env`.

## Status

Phase 1: foundations.

## Data

This repo contains no real student data. Use synthetic data for development and testing.

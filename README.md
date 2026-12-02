# HFN RSVP Backend

Express + MongoDB API for meetup registrations.

## Setup

```bash
cd backend
cp .env.example .env
# Edit .env with your MongoDB URI
npm install
npm run dev
```

API runs at `http://localhost:4000`.

## Email delivery

Run the email service alongside the backend:

```bash
cd ../hyderabad-founder-circle-email-service
npm start
```

It must listen on `http://127.0.0.1:4007`, or `EMAIL_SERVICE_URL` in the
backend environment must point to the deployed email service. The
`EMAIL_SERVICE_AUTH_TOKEN` value must match `SERVICE_AUTH_TOKEN` in the email
service environment. Hackathon registration, team invitations, and password
setup/reset links all use the email service's `/api/v1/email/send` endpoint.
The backend retries a failed service request and then uses direct SMTP when
`SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are also configured in the backend
environment.

## Endpoints

- `GET /` — health
- `POST /api/rsvp` — create registration

### RSVP body

```json
{
  "name": "Ada Lovelace",
  "email": "ada@example.com",
  "phone": "+91…",
  "education": "B.Tech, IIIT Hyderabad, 2024",
  "jobTitle": "Founder",
  "company": "Acme",
  "event": {
    "slug": "founders-open-house",
    "title": "Founders Open House — July",
    "dateISO": "2026-07-18",
    "dateLabel": "Saturday, 18 July 2026",
    "time": "5:00 – 8:00 PM IST",
    "venue": "T-Hub, Phase 2, Madhapur",
    "city": "Hyderabad",
    "format": "Offline"
  }
}
```

`jobTitle` and `company` are optional. Duplicate email + event slug returns `409`.

## Hackathon participation certificates

The backend packages an unchanged copy of the AI HACK × MRDU participation-certificate PDF at
`src/assets/participation-certificate-template.pdf`. Override its location with
`PARTICIPATION_CERTIFICATE_TEMPLATE_PATH` only when deploying a different copy of the same design.
Puppeteer uses one headless Chrome instance and generates PDFs in memory; generated PDFs are uploaded
to the private `certificates` MinIO bucket and are not stored on the server.

Admin certificate APIs:

- `POST /api/admin/hackathons/:hackathonId/certificates/generate`
- `GET /api/admin/hackathons/:hackathonId/certificates`
- `GET /api/admin/hackathons/:hackathonId/certificates/:participantId/download`

Participant certificate APIs:

- `GET /api/hackathons/:hackathonId/certificate`
- `GET /api/hackathons/:hackathonId/certificate/download`

The certificate collection creates a unique `{ hackathonId, participantId }` index. Failed
certificates can be retried from the admin dashboard; participant download URLs are short-lived and
are issued only after the authenticated account is matched to its own certificate.

## Round-2 selection certificates

The supplied `public/certificates/Elegant AI Hackathon Selection Certificate.png` design is bundled
as `src/assets/second-round-selection-certificate.png`. The `certificates:generate-round-2` command
creates an individual PDF for each member (including team leads) on teams listed as disqualified in
the published round-2 decision. It is idempotent, uses bounded Puppeteer concurrency, records failed
attempts for retry, and uploads private PDFs under `{hackathonSlug}/round-2/{participantId}.pdf`.

The admin Registered Teams page exposes a short-lived view link only for members with a generated
round-2 selection certificate. The round-2 certificate collection has a unique
`{ hackathonId, participantId, round }` index.

## Hackathon winner certificates

`certificates:generate-winners` creates one PDF for each of the twelve configured round-2 winning
teams, using the rank-specific templates in `src/assets/winner-certificates/` (`1st.png`,
`2nd.png`, and `3rd.png`). The team name and domain are printed on the certificate; each PDF is
stored once in the private `certificates` bucket under
`{hackathonSlug}/winners/{teamId}.pdf` and shared by all members of that team. Generation requires
the listed teams to exist in the published round-2 qualified results.
The admin Registered Teams page shows a view link for each member only after that team's PDF has
been generated.
Pass additional registered team IDs after the Hackathon slug to generate explicitly requested
additional team certificates using each team's registered problem-statement domain:
`npm run certificates:generate-winners -- ai-hack-x-mrdu-2026 <teamId>`.
These additional unranked certificates continue to use the generic
`src/assets/winner-certificate-template.png` artwork.
Add `--refresh` to regenerate certificates that are already marked generated after updating the
template or layout. Ranked winners see their placement on the participant Certificate dashboard.

## Security note

Never commit `.env`. If a MongoDB password was shared in chat or committed, rotate it in Atlas.

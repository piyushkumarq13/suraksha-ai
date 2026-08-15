# Suraksha AI — End-to-End Demo Script

This is the complete, self-contained demo for **Prompt 4 (final)**. It walks the platform from a citizen's
one-tap SOS all the way through NGO dispatch, on-scene QR verification, triage, and the district command
dashboard — including the voice hotline, live risk heatmap, offline-first queuing, the AI assistant, shelter
management, the public transparency page, the **live AI emergency voice call** and the **Nearby Rescue** directory.

> **Auth rule (verified end-to-end):** a citizen never logs in. Every page in **Part A** is fully anonymous —
> no login prompts anywhere on the citizen flow. Login + OTP is used **only** for the NGO and district consoles.

---

## Prerequisites (one-time)

```bash
cd server && npm install && npm run db:init && npm run db:seed && npm run dev   # API on :4000
cd client && npm install && npm run dev                                          # UI on :5173
```

Open <http://localhost:5173> in a **normal browser tab**.

| Role              | Email / username | Password |
| ----------------- | ---------------- | -------- |
| District official | `dm.chennai@example.gov.in` | `official@123` |
| NGO / rescue team | `operations@chennairapidrescue.org` | `ngo@123` |

(Login is email + password + email OTP. In dev the OTP is shown as `devCode` on screen / server log.)

---

## Part A — Citizen (anonymous, zero login)

1. **Quick SOS** — tap the floating **SOS** button (bottom-right). Pick an event, optionally snap a photo,
   tap **Send SOS**. You're taken to a live **tracking page**; copy the tracking link.
   *(If GPS is denied, Quick SOS asks for an approximate **latitude/longitude** (or a one-tap Chennai default) —
   it never silently reports a made-up coordinate.)*
2. **Voice SOS hotline** — on **/report**, tap 🎤 **Speak in your language** (e.g. Hindi), say
   *"बाढ़ आ गई है, मदद करें, लगभग 20 लोग फंसे हैं"*, then **Send Voice SOS**. The server understands
   `flood / critical / 20 people` and dispatches it.
3. **Live map + risk heatmap** — open **Live Map**. Toggle **Risk heatmap**: green→red zones are live
   rainfall/seismic risk near you. Incident dots (red = critical) and teal shelter diamonds sit on top.
   Click **"I see this too"** on any report to crowd-verify it.
4. **AI assistant** — tap **🤖 Ask Saarthi** (bottom-left). Ask *"nearest shelter"*, *"first aid"*, or
   *"what's active right now"*. Every answer is live from the platform.
5. **Offline-first reporting** — open **DevTools → Network → Offline**, send a Quick SOS/voice SOS. You'll see
   *"queued safely"* + the amber **"N queued"** bar. Turn the network back on — the bar flips to
   *"Queued report(s) sent"*. (Production also caches the app shell via `/sw.js`.)
6. **Shelter finder** — **Find a Shelter** sorts by distance to you with a map, live occupancy and contact info.
7. **Trust & impact** — **Impact** shows live, computed transparency numbers (incidents, NGOs, shelters,
   dispatch completion, broadcasts) — nothing hard-coded.

---

## Part B — NGO / rescue team

Use a **second browser tab** (or Incognito) at <http://localhost:5173/ngo/login>:
`operations@chennairapidrescue.org` / `ngo@123` → OTP → **NGO console**.

1. **Live alert** — while the NGO console is open, go back to the citizen tab and send a Quick SOS near Chennai.
   The alert pops into the NGO dashboard *instantly* (Socket.IO) with distance, type and confirmations.
2. **Claim + smart route** — **Claim**. The dispatch is created with an OSRM **9-step route**, hazards and an
   **ETA (~6 min)**; the citizen's tracker updates live to *en route*.
3. **On-scene verification (QR)** — open the NGO **Dispatches** tab → **Show verify QR**. Scan / open the link
   (or just paste it into a new tab) → **/verify/…** renders the responder's identity, organisation, dispatch
   status and incident — proof-of-authorisation for officials at the scene.
4. **Dispatch lifecycle** — advance **on_scene → completed**; the citizen tracking page follows each phase.
5. **Triage** — upload a scene photo to **Triage**; victims are listed **critical-first** with coordinates and
   confidence (mock CV — YOLOv8 drop-in marked in code).

---

## Part C — District command dashboard

Use a **third tab** at <http://localhost:5173/district/login>:
`dm.chennai@example.gov.in` / `official@123` → OTP → **District console**.

1. **Overview** — KPIs: active incidents, **critical/severe**, **teams deployed**, active dispatches,
   plus the **NGO approval queue**. Verify (or reject) a pending registration — audit-logged immediately.
2. **Incidents** — every report with severity, confirmations and a **Manual assign** dropdown to point an
   unclaimed alert at a specific verified NGO.
3. **Shelters** — update live occupancy/capacity as people arrive.
4. **Broadcasts** — compose a public alert (SMS/WhatsApp/push/email) — it persists to `broadcast_alerts` and
   pushes live to connected citizens.
5. **Audit Log** — every governance action (report created, alert dispatched, claimed, override, NGO verify,
   broadcast sent) with actor and timestamp.

---

## Part D — Verification (automated)

```bash
cd server
node scripts/verifyAll.mjs        # 110 checks across all five prompts
```

Expect **110 passed, 0 failed** (report → matching → live alert → claim → OSRM route → tracking socket pushes →
emergency-contact notify → triage prioritisation → voice intent → risk feed → responder verify → assistant chat →
district queue/shelter/broadcast/override → impact page → Quick SOS e2e → AI voice call lifecycle → direct NGO
alert → call-data retention cleanup → barge-in interruption tagging).

---

## Part E — AI Emergency Voice Call + Nearby Rescue (Prompt 4)

**1. AI Emergency Voice Call** — open **AI Voice Call** in the top nav (or from the home hero), tap
**📞 Start the call**. A green **AI disclosure banner** reminds you this is an AI assistant. **Hold to talk**
(browser speech → the AI listens, the waveform animates, and it speaks back). It asks **one short question at a
time**, so say something like:

- *"There is a big fire near the market, several people are trapped inside."*

The AI infers the disaster type, calls its `create_emergency_report` tool, and dispatches nearby teams. The page
flips to a green **"Help is on the way"** banner with a **View live tracking** link; the full turn transcript stays
on screen. Fallback: if speech is unsupported you can **type** your turn; if anything errors mid-call, a
**Quick SOS** link appears.

- Every turn is persisted (`call_sessions` / `call_messages`), and the dispatch is a real `disaster_post`
  (audit action `ai_call_dispatch`) linked back to the call.
- With `GROQ_API_KEY` set in `server/.env`, transcription uses Groq Whisper and replies use the Groq LLM with
  tool-calling; without it, a deterministic editor produces the same observable flow (all replies play back through
  the browser's SpeechSynthesis).
- An AI-call dispatch can also be reached entirely with text for demo/CI: `POST /api/public/call/turn`.

**2. Nearby Rescue directory** — open **Nearby Rescue**. Verified teams are listed, **sorted by distance from your
location** when GPS allows. Each card has a **📞 Call** (`tel:` link) button and a **🚨 Direct alert** button that
raises a targeted report to *exactly that one NGO* (returns its tracking link). Anonymous.

**3. District call-data retention** — in the **District console → Audit Log**, press **🧹 Run call-data cleanup
now**. It purges call data older than `CALL_DATA_RETENTION_HOURS` (default 48h), shows how many sessions were
deleted, and writes both a `retention_log` row and an `audit_log` entry (`call_retention`). The same purge also
runs automatically every hour in the background.


---

## Part F — AI Emergency Voice Call, phone-style (Prompt 5)

Open **AI Voice Call** in the top nav, tap **📞 Call Suraksha AI**. This is a realistic phone call, not a
walkie-talkie:

- **Ringing → auto-answer.** The line "rings" (~2s, three pulse rings around the avatar) with a live-generated
  ring tone, then the AI picks up and speaks first, introducing itself and asking what's wrong. No buttons to
  hold.
- **Hands-free listening.** Continuous VAD (energy-based) detects when you start and stop speaking. A glow ring
  lights around the avatar while you talk and a live mic meter fills with your level. Utterances are sent as
  complete turns.
- **Barge-in.** Speak while the AI is mid-sentence and it cuts off instantly — the interrupted reply is tagged
  `was_interrupted` on the server, and the transcript shows an **interrupted** badge on that message.
- **In-call controls.** **Mute** (pauses VAD + recording entirely), **Speaker** (best-effort output toggle), and a
  red **Hang up** button that releases the mic. A live **00:00** call timer runs throughout.
- **Check-in + resilience.** If you go quiet for ~25s the AI gently asks "are you still here?". A failed network
  turn retries up to 3 times with a **Reconnecting…** status. If mic access is denied you get a **Quick SOS**
  button plus a **type-your-message** text input, so the call never dead-ends.
- **AI disclosure banner** stays on screen for the whole call, and every successful dispatch lands on the green
  **Help is on the way** panel with a **View live tracking** link (same as Prompt 4).

Implementation notes: `client/src/pages/CallPage.jsx` (phone UI + call state machine) drives
`client/src/lib/callAudio.js` (ring tone, SpeechSynthesis replies, per-utterance MediaRecorder + one-shot Web
Speech transcription, `setSinkId` probe) and `client/src/lib/vad.js` (`EnergyVad`: RMS threshold + adaptive noise
floor + ~700ms silence hangover). Barge-in is a purely client cut-off that then sends `interrupted_message_id` to
`/call/turn`, which the server stores via migration `003_call_interruption.sql`.


---

## Prompt 3 feature map

| Feature | Server | Client |
| ------- | ------ | ------ |
| Web-simulated multilingual voice SOS | `POST /api/disasters/voice` + `services/voiceService.js` (Whisper/Twilio drop-ins commented) | `components/VoiceSosLine.jsx` + `lib/voice.js` (Web Speech API) |
| Real-time risk/incident heatmap | `GET /api/public/risk` (`services/riskDataService.js`, pluggable IMD/USGS mocks) | `LeafletMap` heat prop + `pages/PublicMapPage.jsx` |
| Shelter finder (citizen + district admin) | `PATCH /api/district/shelters/:id` | `pages/SheltersPage.jsx` + `pages/district/DistrictSheltersPage.jsx` |
| Rescue-worker QR verification | `GET /api/public/verify/:token` (`responder_verification_token`) | `pages/VerifyPage.jsx` + `components/QrCode.jsx` |
| Offline-first reporting | JSON-safe replay of queued reports | `lib/offline.js` (IndexedDB) + `public/sw.js` + `components/SyncIndicator.jsx` |
| District command + audit trail | `districtController.js` (queue/reject/shelter/override/broadcast) | `DistrictOverview/Incidents/Shelters/Broadcasts` |
| In-app AI assistant | `POST /api/public/assistant/chat` (`services/assistantService.js`) | `components/ChatWidget.jsx` |
| Public trust/impact page | `GET /api/public/impact` (all live-computed) | `pages/ImpactPage.jsx` |

### Notes / intentional mocks

- **ASR**: browser Web Speech API in the web demo; `server/services/voiceService.js` documents the Whisper and
  Twilio-Voice drop-ins (commented, ready to wire).
- **Risk data**: deterministic mock basins/faults marked `mock-imd-rainfall` / `mock-usgs-earthquake`; the service
  accepts a provider plugin at the same boundary.
- **Broadcast/SMS/email**: live socket push to citizens; SMS/WhatsApp/email adapters are stubbed behind the same
  interfaces as the alert notifications.
- **Triage CV**: mock prioritisation with a YOLOv8 drop-in marked in `server/controllers/ngoController.js`.
- **OSRM**: real routing when `OSRM_HOST` is set, deterministic mock otherwise.

---

## Prompt 4 feature map

| Feature | Server | Client |
| ------- | ------ | ------ |
| Shared emergency pipeline (Part A) | \services/emergencyService.js\ � \createEmergency()\ used by form, Quick SOS, voice line and AI call; collision-safe tracking tokens; optional \directNgoId\ targeted alert | \components/QuickSos.jsx\ � manual-location fallback + visible errors |
| Live AI emergency voice call | \services/groqService.js\ (Whisper/LLM/tool-calling, mock editor fallback) + \services/callService.js\ (session/turn/dispatch) + \POST /api/public/call/start|turn|end\ + \GET /call/transcript/:token\ | \pages/CallPage.jsx\ � walkie-talkie UI, waveform, AI-disclosure banner, live transcript, help-on-the-way banner, Quick SOS fallback |
| Call persistence + dispatch link | \db/migrations/002_call_tables.sql\ (\call_sessions\, \call_messages\, \call_disaster_links\, \etention_log\; additive \udit_log\ entity_type widening) + \initDb.js\ multi-migration runner | � |
| Call-data retention (48h) | \services/callRetentionService.js\ � hourly scheduler in \index.js\ + \POST /api/district/calls/cleanup\ | \DistrictAuditLogPage.jsx\ � \Run call-data cleanup now\ button |
| Nearby Rescue directory + direct alert | \GET /api/public/ngos\ + \POST /api/public/direct-alert\ (targets exactly one NGO) | \pages/NgosDirectoryPage.jsx\ � distance-sorted, \	el:\ call + direct-alert buttons |

### Prompt 4 env vars (\server/.env\)

- \GROQ_API_KEY\ � enable real Whisper transcription + Llama chat with tool-calling; leave empty for the deterministic demo editor.
- \GROQ_STT_MODEL\, \GROQ_LLM_MODEL\, \GROQ_LLM_FALLBACK\, \GROQ_BASE_URL\ � model overrides.
- \CALL_DATA_RETENTION_HOURS\ (default 48) � retention window. \CALL_TURN_LIMIT\ (default 20) � history summarisation threshold.

---

## Prompt 5 feature map

| Feature | Server | Client |
| ------- | ------ | ------ |
| Phone-style call screen (ringing → auto-answer → connected → ended) | \POST /api/public/call/start|turn|end\ already ships start/turn/end; client drives the state machine | \pages/CallPage.jsx\ � ring pulse rings, auto-answer with AI speaking first, live call timer, mute/speaker/hang-up |
| Continuous hands-free VAD listening | � | \lib/vad.js\ � \EnergyVad\ (RMS threshold, adaptive noise floor, ~700ms silence hangover, min-speech blip filter) + \lib/callAudio.js\ per-utterance \MediaRecorder\ + one-shot Web Speech transcription |
| Barge-in + interruption tagging | \db/migrations/003_call_interruption.sql\ (\was_interrupted\) + \callService.runTurn\ marks the targeted \call_messages\ row via \interrupted_message_id\ | \CallPage.jsx\ stops local SpeechSynthesis instantly, sends \interrupted_message_id\, transcript shows \interrupted\ badge |
| Latency/network resilience | \POST /api/public/call/turn\ returns 409/404 on stale sessions, 501 when audio transcription lacks \GROQ_API_KEY\ (clean error, not a 500) | retry loop (3 attempts, 1.5s), \Reconnecting�\ status, ~25s "are you still there?" check-in, \seqRef\ drops superseded in-flight turns |
| Mic-denied / accessibility fallback | � | Quick SOS link + text input + "Retry microphone" while the call stays connected |

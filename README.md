# PV Intake & Triage Console

Adverse-event intake and triage workflow demo for pharmacovigilance.

**Live demo:** https://r6j9p36xbegaek4lcdp5268p.macaly.app

> This is a fictional, educational demonstration. Do not use it for real patient data, clinical decisions or regulatory submissions.

## Features
- Fictional demo companies: a public company list on the report form, and a private dashboard link per company
- Valid-case check (ICH E2D: identifiable patient, reporter, suspect product, adverse event) and Day 0; the reporter is asked automatically for missing information
- Report source (spontaneous, clinical study, solicited, literature) and special situations (pregnancy, overdose, medication error, lack of effect, off-label use, occupational exposure)
- Expectedness against reference safety information imported as a file: an RSI file from the Protocol Builder (the RSI in force on the onset date, by region) or a CCSI file from the Labelling Workbench
- Event terms coded with the Study Medical Dictionary from the Medical Coding Trainer (app-made, not MedDRA)
- Deadlines per regulator: FDA (21 CFR 312.32, 314.80), EMA (EU CTR Article 42, GVP Module VI) and CDSCO (NDCT Rules 2019)
- Company causality (WHO-UMC) and medical review by a second person, then the case is locked
- Follow-up information as new case versions, with a history of what changed
- E2B(R3)-shaped XML per case (training file)
- Signal detection by disproportionality (PRR), with a signal file for the Labelling Workbench
- Study cases page: the HRP-301 trial SAEs with narratives and an export for the CSR & Narrative Studio, SAE reconciliation with the CDM Query & Edit-Check Console export, and a DSUR line listing from the Protocol Builder's DSUR inputs
- Email confirmations and team alerts, tasks, status tracking, audit log, duplicate flags and deadline reminders

## Tech stack
TanStack Start, React, Tailwind CSS, Convex (database, auth, scheduled jobs). Built on Macaly Cloud.

## About this repository
This is a **source backup** of the app as it runs on Macaly Cloud. The live demo stays on Macaly. The repository holds the app's own code (routes, Convex backend, tests, theme). It leaves out secrets (`.env.local`), Convex's generated files, the generic shadcn/ui component files, and Macaly-specific tooling. To run it yourself you would need to regenerate those with the shadcn CLI and `npx convex dev`, create your own Convex project, and set an email endpoint for the OTP sign-in and alerts (`OTP_ENDPOINT`, `EMAIL_NOTIFICATION_ENDPOINT`). The Macaly bridge package (`@macaly/bridge`) in `src/routes/__root.tsx` and `vite.config.ts` would need to be removed.

> The live demo's database and email features may differ from what you run yourself; you would need to set up your own Convex project and email provider.

## Attribution
Created by **Khan Gulrez Shagufa Fazal Ahmed**.

If you reuse or adapt this project, please credit the original author and link back to https://github.com/randomthingsonlineatsk-cloud/pv-intake-triage-console. The Apache License 2.0 requires you to keep the `LICENSE` and `NOTICE` files with any copy you distribute.

## License
Licensed under the [Apache License 2.0](LICENSE). Copyright 2026 Khan Gulrez Shagufa Fazal Ahmed.

# Medora 💊

> AI-powered medication management that transforms a prescription into a personalized, safe, and intelligent medication schedule.

---

## Overview

Medora is an AI-powered healthcare platform designed to simplify medication management for patients.

Instead of manually interpreting prescriptions, remembering complex schedules, and worrying about drug interactions, users simply upload a prescription. Medora extracts medicines using OCR and AI, identifies each medication from a comprehensive medicine database, analyses ingredient-level interactions, generates a clinically informed medication schedule, and helps patients stay adherent through intelligent reminders.

The long-term vision is to become an AI medication companion that improves adherence, reduces medication errors, and makes healthcare more accessible.

---

## Features

### Prescription OCR

- Upload a prescription image or PDF
- Automatic OCR text extraction
- AI-assisted medicine identification
- Manual review before confirmation

---

### Intelligent Medicine Matching

- Large Indian medicine database
- Ingredient-level lookup
- Brand and generic medicine matching
- Confidence scoring
- Manual correction workflow

---

### Smart Scheduling

Automatically generates a medication schedule based on:

- Frequency
- Food requirements
- Empty stomach medicines
- Morning/night preferences
- Spacing between doses
- Ingredient conflicts
- Clinical scheduling rules

---

### Drug Safety Engine

Detects:

- Duplicate ingredients
- Potential interactions
- Scheduling conflicts
- Contraindications (where supported)

Provides clear explanations instead of simply showing warnings.

---

### Medication Workspace

Patients can:

- View today's medicines
- Mark medicines as completed
- Review previous prescriptions
- Track adherence
- View missed doses

---

### Prescription History

Stores previous prescriptions, schedules and medication history for future reference.

---

### Authentication

- Firebase Authentication
- Email & Password
- Google Sign-In

---

### Cloud Storage

Prescription images are securely uploaded and stored using Cloudinary.

---

### Cross Platform

- Next.js Web Application
- React Native (Expo) Mobile Application
- Shared backend APIs

---

## Technology Stack

### Frontend

- Next.js
- React
- TypeScript
- Tailwind CSS

### Mobile

- Expo
- React Native
- Expo Router

### Backend

- Next.js API Routes
- TypeScript

### Database

- Firebase Firestore

### Authentication

- Firebase Authentication

### Image Storage

- Cloudinary

### OCR

- Tesseract OCR

### State Management

- Zustand
- React Query

---

## Architecture

```
                User
                  │
                  ▼
      Upload Prescription
                  │
                  ▼
            Cloudinary
                  │
                  ▼
          OCR Processing
                  │
                  ▼
      Medicine Identification
                  │
                  ▼
      Ingredient Mapping Engine
                  │
                  ▼
     Clinical Scheduling Engine
                  │
                  ▼
        Safety Rule Engine
                  │
                  ▼
      Personalized Schedule
                  │
                  ▼
 Reminder System + History
```

---

## Current Roadmap

### Completed

- Prescription upload
- OCR pipeline
- Medicine database
- Medicine matching
- Review workflow
- Scheduling engine
- Safety engine
- Workspace
- History

### In Progress

- Native mobile application
- Push notifications
- Cloud synchronization
- User accounts

### Planned

- WhatsApp reminders
- Email reminders
- Apple Health integration
- Google Fit integration
- Siri Shortcuts
- Doctor dashboard
- Caregiver mode
- Pharmacy integration
- AI medication assistant
- Refill prediction
- Side-effect tracking

---

## Vision

Medication management should not require patients to understand complex prescriptions.

Medora aims to bridge the gap between doctors, pharmacies, and patients by transforming prescriptions into safe, understandable, and actionable daily schedules.

Our goal is to reduce medication errors, improve adherence, and ultimately improve patient outcomes through intelligent healthcare software.

---

## Disclaimer

Medora is designed to assist patients and should not replace professional medical advice. Users should always consult qualified healthcare professionals before making decisions regarding medications or treatment.

---

## Developer

Created by **Akshaj Panjnani**

Built with the vision of making medication management simple, intelligent, and accessible through AI.
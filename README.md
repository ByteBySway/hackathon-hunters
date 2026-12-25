<div align="center">

<a href="https://hackathon-hunters.vercel.app">
  <img src="assets/banner.jpg" alt="Hackathon Hunters — Live Hackathon Index" width="100%" />
</a>

<br />
<br />

[![Live Index](https://img.shields.io/badge/Live%20Index-hackathon--hunters.vercel.app-09090b?style=flat-square&logo=vercel&logoColor=white)](https://hackathon-hunters.vercel.app)
[![Hourly Sync](https://img.shields.io/badge/Sync-Hourly%20(17%20*%20*%20*%20*)-10b981?style=flat-square&logo=github-actions&logoColor=white)](https://github.com/ByteBySway/hackathon-hunters/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square)](LICENSE)

**Live, automated index of open and upcoming hackathons across Devpost, Unstop, Devfolio, HackerEarth, and HackClub.**

[Open Live Index](https://hackathon-hunters.vercel.app) · [Tracking Board](https://hackathon-hunters.vercel.app/board) · [Actions Status](https://github.com/ByteBySway/hackathon-hunters/actions)

</div>

---

## ⚡ Core Features

- **Live 5-Source Indexing**: Automatically fetches real open and upcoming hackathons from **Devpost**, **Unstop**, **Devfolio**, **HackerEarth**, and **HackClub** public APIs (with safe fallback if an upstream source is temporarily unavailable).
- **Automated Hourly Cloud Schedule**: GitHub Actions runs [`lily_updater.js`](lily_updater.js) every hour at `:17 UTC` (off-peak to reduce GitHub cron throttling), validates the dataset with `npm test`, commits changes to `data.js`, and triggers Vercel deployments.
- **Clean, Fast Interface**: Refined dark UI with Standout Prizes spotlight, live source pills with counts, Grid/List views, progressive pagination, normalized prize pools (USD/INR/EUR/GBP), keyboard search (`/`), urgency indicators, and live countdowns.
- **Local Tracking Board**: Bookmark events and move them across Bookmarked, Applied, Building, Submitted, and Won/Done — persisted in `localStorage`.
- **PDF Brief Export**: Generate downloadable PDF briefs via jsPDF with a printable HTML fallback.
- **Smart Edge Caching**: Vercel serves `index.html` and `data.js` with `no-store` headers while caching static assets.

---

## Architecture Overview

```mermaid
graph TD
    A["GitHub Actions Cron (17 * * * *)"] -->|"node lily_updater.js"| B["Live Aggregator"]
    B -->|"Public APIs"| C["Devpost · Unstop · Devfolio · HackerEarth · HackClub"]
    C -->|"Normalize & Deduplicate"| D["data.js (minified)"]
    D -->|"npm test (validate.js)"| E["GitHub main"]
    E -->|"Auto Deploy"| F["Vercel"]
    F -->|"Zero-Cache Data Headers"| G["hackathon-hunters.vercel.app"]
```

---

## 📂 Project Structure

```text
hackathon-hunters/
├── index.html                   # Master Responsive Single-Page Application
├── styles.css                   # Glassmorphism & Custom Tailwind Theme Styles
├── app.js                       # Client-Side Application Engine & PDF Exporter
├── data.js                      # Live Multi-Source Hackathon Dataset
├── lily_updater.js              # Multi-Source Deep-Research Aggregator Script
├── lily_updater.py              # Alternate Python Aggregator Script
├── scripts/
│   └── validate.js              # Config, Syntax & Dataset Validation Suite
├── package.json                 # Project Metadata & Scripts
├── vercel.json                  # Vercel Routing, Security & Cache Header Rules
├── LICENSE                      # MIT License
├── .github/
│   └── workflows/
│       └── lily_auto_update.yml # Hourly Automated GitHub Actions Cloud Pipeline
└── assets/
    ├── logo.jpg                 # Brand Logo
    └── banner.jpg               # Hero Banner Image
```

---

## 🚀 Local Development

```bash
# Clone the repository
git clone https://github.com/ByteBySway/hackathon-hunters.git

# Navigate to project directory
cd hackathon-hunters

# Run deep-research updater locally
node lily_updater.js
```

---

## 📜 License

Distributed under the MIT License. See `LICENSE` for more information.

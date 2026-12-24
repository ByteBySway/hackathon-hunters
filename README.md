# 📡 Hackathon Hunters — Global Deep-Research Radar

<div align="center">

![Hackathon Hunters Banner](assets/banner.jpg)

[![Live Website](https://img.shields.io/badge/Live%20Radar-hackathon--hunters.vercel.app-0284c7?style=for-the-badge&logo=vercel)](https://hackathon-hunters.vercel.app)
[![Hourly Auto-Update](https://img.shields.io/badge/Automation-Every%20Hour%20(24%2F7)-10b981?style=for-the-badge&logo=github-actions)](https://github.com/ByteBySway/hackathon-hunters/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg?style=for-the-badge)](LICENSE)

**Unbiased, Automated Deep-Research Intelligence for Hackers & Builders Across 10+ Global Platforms**

[🌐 View Live Radar](https://hackathon-hunters.vercel.app) • [📋 My Hunt Board](https://hackathon-hunters.vercel.app) • [📄 Export PDF Dossiers](https://hackathon-hunters.vercel.app)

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

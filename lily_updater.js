/**
 * Hackathon Hunters — Live Multi-Source Aggregator
 * Fetches real open and upcoming hackathons from 5 public JSON APIs:
 *   1. Devpost     (open + upcoming, sorted by prize-amount)
 *   2. Unstop      (pages 1–2 of open hackathons)
 *   3. Devfolio    (application_open + upcoming)
 *   4. HackerEarth (official public events JSON feed)
 *   5. HackClub    (official public upcoming hackathons API)
 *
 * Writes normalized, deduplicated dataset to data.js while safely preserving
 * the previous valid data.js if every upstream source is temporarily unreachable.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; HackathonHuntersBot/2.0; +https://github.com/ByteBySway/hackathon-hunters)',
  'Accept': 'application/json'
};

const FETCH_TIMEOUT_MS = 12000;
const INR_PER_USD = 85;
const SOURCE_NAMES = ['Devpost', 'Unstop', 'Devfolio', 'HackerEarth', 'HackClub'];

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { ...HEADERS, ...(options.headers || {}) },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return res.json();
}

function normalizeUrl(raw, fallback = '') {
  if (!raw || typeof raw !== 'string') return fallback;
  let trimmed = raw.trim();
  if (trimmed.startsWith('//')) trimmed = 'https:' + trimmed;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
  } catch {
    return fallback;
  }
  return fallback;
}

function stripHtml(input) {
  return String(input || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDevpostPrize(prizeHtml) {
  const clean = stripHtml(prizeHtml);
  let currency = '$';
  if (clean.includes('₹') || /\bINR\b/i.test(clean)) currency = '₹';
  else if (clean.includes('€') || /\bEUR\b/i.test(clean)) currency = '€';
  else if (clean.includes('£') || /\bGBP\b/i.test(clean)) currency = '£';

  const numericMatch = clean.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  const amount = numericMatch ? Math.round(Number(numericMatch[1])) : 0;
  return { amount, currency };
}

function parseDevpostDates(dateStr) {
  const fallbackEnd = new Date(Date.now() + 14 * 86400000).toISOString();
  if (!dateStr || typeof dateStr !== 'string') {
    return { start: null, end: fallbackEnd };
  }

  const parts = dateStr.split(/\s*[–—-]\s*/).map(p => p.trim()).filter(Boolean);
  if (parts.length === 0) return { start: null, end: fallbackEnd };

  const parseDate = (s, yearHint) => {
    let str = s;
    if (!/\b20\d{2}\b/.test(str) && yearHint) {
      str = `${str}, ${yearHint}`;
    }
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? null : d;
  };

  if (parts.length === 1) {
    const d = parseDate(parts[0]);
    if (d) d.setUTCHours(23, 59, 0, 0);
    return { start: d ? d.toISOString() : null, end: d ? d.toISOString() : fallbackEnd };
  }

  const yearMatch = parts[1].match(/\b(20\d{2})\b/);
  const endYear = yearMatch ? yearMatch[1] : String(new Date().getUTCFullYear());

  let endPart = parts[1];
  if (/^\d{1,2},?\s*20\d{2}$/.test(endPart)) {
    const monthMatch = parts[0].match(/^([A-Za-z]+)/);
    if (monthMatch) endPart = `${monthMatch[1]} ${endPart}`;
  }

  const endDate = parseDate(endPart, endYear);
  const startDate = parseDate(parts[0], endDate ? String(endDate.getUTCFullYear()) : endYear);

  if (endDate) endDate.setUTCHours(23, 59, 0, 0);

  return {
    start: startDate ? startDate.toISOString() : null,
    end: endDate ? endDate.toISOString() : fallbackEnd
  };
}

function getNormalizedUsd(amount, currency) {
  const n = Number(amount) || 0;
  if (currency === '₹') return Math.round(n / INR_PER_USD);
  if (currency === '€') return Math.round(n * 1.08);
  if (currency === '£') return Math.round(n * 1.27);
  return n;
}

function toSafeSlug(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function uniqueStrings(arr, limit = 6) {
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const clean = stripHtml(item).trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

async function fetchDevpost() {
  const urls = [
    'https://devpost.com/api/hackathons?status[]=open&order_by=prize-amount&per_page=30',
    'https://devpost.com/api/hackathons?status[]=upcoming&order_by=prize-amount&per_page=20'
  ];

  const responses = await Promise.allSettled(urls.map(u => fetchJson(u)));
  const rawList = [];
  for (const r of responses) {
    if (r.status === 'fulfilled' && Array.isArray(r.value.hackathons)) {
      rawList.push(...r.value.hackathons);
    }
  }
  if (rawList.length === 0) throw new Error('No Devpost data returned');

  const now = Date.now();
  return rawList
    .filter(item => item && item.title && item.url && !item.winners_announced)
    .map(item => {
      const { amount, currency } = parseDevpostPrize(item.prize_amount);
      const { start, end } = parseDevpostDates(item.submission_period_dates);
      const loc = stripHtml(item.displayed_location?.location || 'Online');
      const isOnline = /online|virtual|global/i.test(loc) || item.displayed_location?.icon === 'globe';
      const themes = Array.isArray(item.themes) ? item.themes.map(t => t.name).filter(Boolean) : [];
      const regUrl = normalizeUrl(item.url);
      const submitUrl = normalizeUrl(item.start_a_submission_url, regUrl);
      const thumb = normalizeUrl(item.thumbnail_url, '');
      const status = item.open_state === 'upcoming' ? 'upcoming' : 'live';
      const deadlineMs = new Date(end).getTime();

      if (Number.isNaN(deadlineMs) || deadlineMs < now - 3600000) return null;

      return {
        id: `devpost-${item.id || toSafeSlug(item.title)}`,
        source: 'Devpost',
        title: stripHtml(item.title),
        organizer: stripHtml(item.organization_name || 'Devpost Organizer'),
        logo: thumb || 'assets/logo.jpg',
        coverImage: thumb || '',
        status,
        statusLabel: status === 'upcoming' ? 'Upcoming' : 'Live',
        mode: isOnline ? 'Online' : 'In-Person',
        location: isOnline ? 'Global Virtual' : loc,
        totalPrizePool: amount,
        currency,
        participantsCount: Number(item.registrations_count) || 0,
        featured: Boolean(item.featured),
        tags: uniqueStrings([...themes, 'Devpost'], 5),
        shortTeaser: `${stripHtml(item.organization_name || 'Hosted on Devpost')} hackathon${themes.length ? ` focused on ${themes.slice(0, 3).join(', ')}` : ''}. ${item.submission_period_dates ? `Window: ${item.submission_period_dates}.` : ''}`,
        timelines: {
          registrationDeadline: end,
          revealDate: start || new Date(now).toISOString(),
          submissionDeadline: end,
          winnerAnnouncement: null
        },
        eligibility: {
          minAge: 18,
          allowedRoles: item.invite_only ? ['Invite Only'] : ['Students', 'Developers', 'Designers', 'Founders'],
          teamSizeMin: 1,
          teamSizeMax: 4,
          geography: isOnline ? 'Global (check official rules)' : loc,
          studentOnly: false,
          prerequisites: item.eligibility_requirement_invite_only_description
            ? stripHtml(item.eligibility_requirement_invite_only_description)
            : 'Check official Devpost rules page for full eligibility criteria.'
        },
        tracks: themes.length > 0
          ? themes.map((name, idx) => ({
              id: `dp-${item.id}-track-${idx + 1}`,
              title: name,
              prize: amount > 0 ? `Part of ${currency}${amount.toLocaleString()} pool` : 'See official page',
              problemStatement: `Submissions aligned with ${name} under ${stripHtml(item.title)}.`,
              keyRequirements: ['Review track guidelines on the official Devpost page.'],
              evaluationCriteria: 'See official Devpost judging criteria.'
            }))
          : [],
        judges: [],
        rules: {
          repoRequirement: 'Public repository or submission package per Devpost rules',
          demoVideoMaxSecs: null,
          liveUrlRequired: null,
          slideDeckRequired: null,
          codeFreshness: 'See official rules on Devpost.'
        },
        winningPlaybook: {
          techStackRecommendation: 'Match the sponsor stack listed on the official Devpost page.',
          proTips: [
            'Read the judging rubric on the official page and map each criterion to a clear feature in your demo.',
            'Submit a concise demo video early so you have buffer before the final deadline.'
          ]
        },
        registrationUrl: regUrl,
        submissionUrl: submitUrl
      };
    })
    .filter(Boolean);
}

async function fetchUnstop() {
  const urls = [
    'https://unstop.com/api/public/opportunity/search-result?opportunity=hackathons&oppstatus=open&per_page=25&page=1',
    'https://unstop.com/api/public/opportunity/search-result?opportunity=hackathons&oppstatus=open&per_page=25&page=2'
  ];

  const responses = await Promise.allSettled(urls.map(u => fetchJson(u)));
  const rawList = [];
  for (const r of responses) {
    if (r.status === 'fulfilled' && Array.isArray(r.value?.data?.data)) {
      rawList.push(...r.value.data.data);
    }
  }
  if (rawList.length === 0) throw new Error('No Unstop data returned');

  const now = Date.now();
  return rawList
    .filter(item => item && item.title && (item.seo_url || item.public_url))
    .map(item => {
      const regUrl = normalizeUrl(
        item.seo_url || (item.public_url ? `https://unstop.com/${item.public_url.replace(/^\/+/, '')}` : '')
      );
      if (!regUrl) return null;

      const req = item.regnRequirements || {};
      const endRaw = req.end_regn_dt || item.end_date;
      const startRaw = req.start_regn_dt || item.start_date;
      const endDate = endRaw ? new Date(endRaw) : null;
      const startDate = startRaw ? new Date(startRaw) : null;

      if (!endDate || Number.isNaN(endDate.getTime()) || endDate.getTime() < now) {
        return null;
      }

      const prizes = Array.isArray(item.prizes) ? item.prizes : [];
      let totalPrize = 0;
      let currency = '₹';
      const poolEntry = prizes.find(p => /pool/i.test(String(p.rank || '')) && Number(p.cash) > 0);
      if (poolEntry) {
        totalPrize = Math.round(Number(poolEntry.cash));
        if (poolEntry.currencyCode === 'USD') currency = '$';
      } else {
        for (const p of prizes) {
          const val = Number(p.cash) || 0;
          if (val > 0) totalPrize += Math.round(val);
          if (p.currencyCode === 'USD') currency = '$';
        }
      }

      const region = String(item.region || '').toLowerCase();
      let mode = 'Online';
      if (region === 'hybrid') mode = 'Hybrid';
      else if (region === 'offline' || region === 'in-person') mode = 'In-Person';

      const filters = Array.isArray(item.filters) ? item.filters : [];
      const eligibleNames = uniqueStrings(
        filters.filter(f => f.type === 'eligible' && f.name).map(f => f.name),
        4
      );
      const isStudentOnly = eligibleNames.some(n => /student|undergraduate|postgraduate|school/i.test(n)) &&
        !eligibleNames.some(n => /professional|open to all/i.test(n));

      const domainTags = uniqueStrings(
        [
          ...filters.filter(f => f.type !== 'eligible' && f.name).map(f => f.name),
          item.subtype === 'online_coding_challenge' ? 'Coding' : '',
          prizes.some(p => p.pre_placement_opportunity || p.pre_placement_internship) ? 'PPI / Internship' : '',
          'Unstop'
        ],
        5
      );

      const orgName = stripHtml(item.organisation?.name || 'Unstop Organizer');
      const logo = normalizeUrl(item.logoUrl2 || item.organisation?.logoUrl2 || item.organisation?.logoUrl, 'assets/logo.jpg');
      const status = startDate && !Number.isNaN(startDate.getTime()) && startDate.getTime() > now ? 'upcoming' : 'live';

      return {
        id: `unstop-${item.id || toSafeSlug(item.title)}`,
        source: 'Unstop',
        title: stripHtml(item.title),
        organizer: orgName,
        logo,
        coverImage: '',
        status,
        statusLabel: status === 'upcoming' ? 'Upcoming' : 'Live',
        mode,
        location: mode === 'Online' ? 'India & Virtual' : 'India',
        totalPrizePool: totalPrize,
        currency,
        participantsCount: Number(item.registerCount) || 0,
        featured: Boolean(item.featured || totalPrize >= 100000),
        tags: domainTags.length ? domainTags : ['Unstop'],
        shortTeaser: `Hosted by ${orgName} on Unstop.${eligibleNames.length ? ` Open to ${eligibleNames.slice(0, 3).join(', ')}.` : ''}${req.remain_days ? ` Registration: ${req.remain_days}.` : ''}`,
        timelines: {
          registrationDeadline: endDate.toISOString(),
          revealDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate.toISOString() : new Date(now).toISOString(),
          submissionDeadline: endDate.toISOString(),
          winnerAnnouncement: null
        },
        eligibility: {
          minAge: 18,
          allowedRoles: eligibleNames.length ? eligibleNames : ['Students', 'Developers'],
          teamSizeMin: Number(req.min_team_size) || 1,
          teamSizeMax: Number(req.max_team_size) || 4,
          geography: 'India (verify international eligibility on Unstop)',
          studentOnly: isStudentOnly,
          prerequisites: 'Register through Unstop with a verified account.'
        },
        tracks: prizes.length > 0
          ? prizes
              .filter(p => Number(p.cash) > 0 || p.others)
              .slice(0, 4)
              .map((p, idx) => ({
                id: `unstop-${item.id}-prize-${idx + 1}`,
                title: stripHtml(p.rank || `Award ${idx + 1}`),
                prize: Number(p.cash) > 0
                  ? `${currency}${Math.round(Number(p.cash)).toLocaleString()}${p.pre_placement_opportunity ? ' + PPI' : ''}`
                  : stripHtml(p.others || 'Rewards & Certificate'),
                problemStatement: stripHtml(p.others || 'See the official Unstop page for round details and problem statements.'),
                keyRequirements: ['Complete registration before deadline on Unstop.'],
                evaluationCriteria: 'See official Unstop listing.'
              }))
          : [],
        judges: [],
        rules: {
          repoRequirement: 'Check round-specific deliverables on Unstop',
          demoVideoMaxSecs: null,
          liveUrlRequired: null,
          slideDeckRequired: null,
          codeFreshness: 'See official rules on Unstop.'
        },
        winningPlaybook: {
          techStackRecommendation: 'Verify allowed tech stack and round format on the official Unstop page.',
          proTips: [
            'Check whether Round 1 includes an MCQ quiz or PPT screening before coding begins.',
            'Form your team early to meet Unstop team-size constraints before registration locks.'
          ]
        },
        registrationUrl: regUrl,
        submissionUrl: regUrl
      };
    })
    .filter(Boolean);
}

async function fetchDevfolio() {
  const url = 'https://api.devfolio.co/api/search/hackathons';
  const bodies = [
    { type: 'application_open', from: 0, size: 30 },
    { type: 'upcoming', from: 0, size: 15 }
  ];

  const responses = await Promise.allSettled(
    bodies.map(body => fetchJson(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }))
  );

  const hits = [];
  for (const r of responses) {
    if (r.status === 'fulfilled' && Array.isArray(r.value?.hits?.hits)) {
      hits.push(...r.value.hits.hits);
    }
  }
  if (hits.length === 0) throw new Error('No Devfolio data returned');

  const now = Date.now();
  return hits
    .map(hit => hit?._source)
    .filter(item => item && item.name && item.slug && !item.private)
    .map(item => {
      const settings = item.hackathon_setting || {};
      const regEndRaw = settings.reg_ends_at || item.ends_at;
      const startRaw = item.starts_at || settings.reg_starts_at;
      const endDate = regEndRaw ? new Date(regEndRaw) : null;
      const startDate = startRaw ? new Date(startRaw) : null;

      if (!endDate || Number.isNaN(endDate.getTime()) || endDate.getTime() < now) {
        return null;
      }

      const mode = item.is_online ? 'Online' : item.apply_mode === 'both' ? 'Hybrid' : 'In-Person';
      const locParts = [item.city, item.country].filter(Boolean);
      const location = mode === 'Online' ? 'Global Virtual' : (locParts.join(', ') || stripHtml(item.location || 'See official page'));
      const regUrl = normalizeUrl(settings.external_apply_url || `https://${item.slug}.devfolio.co/`, 'https://devfolio.co/hackathons');
      const themes = Array.isArray(item.themes) ? item.themes.map(t => t.name).filter(Boolean) : [];
      const logo = normalizeUrl(settings.logo || item.logo, 'assets/logo.jpg');
      const cover = normalizeUrl(item.cover_img, '');
      const status = startDate && !Number.isNaN(startDate.getTime()) && startDate.getTime() > now + 3 * 86400000 ? 'upcoming' : 'live';
      const teaser = stripHtml(item.tagline || item.desc || `Builder hackathon hosted on Devfolio (${location}).`).slice(0, 220);

      return {
        id: `devfolio-${toSafeSlug(item.slug || item.name)}`,
        source: 'Devfolio',
        title: stripHtml(item.name),
        organizer: stripHtml(item.hosted_by || `${item.name} Team`),
        logo,
        coverImage: cover,
        status,
        statusLabel: status === 'upcoming' ? 'Upcoming' : 'Live',
        mode,
        location,
        totalPrizePool: 0,
        currency: '$',
        participantsCount: Number(item.participants_count) || 0,
        featured: Boolean(item.featured),
        tags: uniqueStrings([...themes, 'Devfolio'], 5),
        shortTeaser: teaser,
        timelines: {
          registrationDeadline: endDate.toISOString(),
          revealDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate.toISOString() : new Date(now).toISOString(),
          submissionDeadline: (item.ends_at && !Number.isNaN(new Date(item.ends_at).getTime()))
            ? new Date(item.ends_at).toISOString()
            : endDate.toISOString(),
          winnerAnnouncement: settings.winner_announce_at || null
        },
        eligibility: {
          minAge: 18,
          allowedRoles: settings.women_only ? ['Women in Tech'] : ['Students', 'Developers', 'Designers', 'Builders'],
          teamSizeMin: 1,
          teamSizeMax: 4,
          geography: mode === 'Online' ? 'Global' : location,
          studentOnly: false,
          prerequisites: 'Apply on Devfolio with a GitHub profile.'
        },
        tracks: [],
        judges: [],
        rules: {
          repoRequirement: 'Public GitHub repo submitted via Devfolio',
          demoVideoMaxSecs: null,
          liveUrlRequired: null,
          slideDeckRequired: null,
          codeFreshness: 'Built during the official hackathon window.'
        },
        winningPlaybook: {
          techStackRecommendation: 'Check sponsor bounties and track requirements on the Devfolio event page.',
          proTips: [
            'Keep your Devfolio profile complete (GitHub, resume, past projects) for higher acceptance rates.'
          ]
        },
        registrationUrl: regUrl,
        submissionUrl: regUrl
      };
    })
    .filter(Boolean);
}

async function fetchHackerEarth() {
  const url = 'https://www.hackerearth.com/chrome-extension/events/';
  const json = await fetchJson(url);
  const list = Array.isArray(json?.response) ? json.response : [];
  const now = Date.now();

  return list
    .filter(item => item && item.title && item.url && /hackathon/i.test(String(item.url)))
    .map(item => {
      const endRaw = item.end_utc_tz || item.end_tz;
      const startRaw = item.start_utc_tz || item.start_tz;
      const endDate = endRaw ? new Date(String(endRaw).replace(' ', 'T')) : null;
      const startDate = startRaw ? new Date(String(startRaw).replace(' ', 'T')) : null;

      if (!endDate || Number.isNaN(endDate.getTime()) || endDate.getTime() < now) {
        return null;
      }

      const regUrl = normalizeUrl(item.url);
      if (!regUrl) return null;

      const isUpcoming = String(item.status || '').toUpperCase() === 'UPCOMING' ||
        (startDate && !Number.isNaN(startDate.getTime()) && startDate.getTime() > now);
      const status = isUpcoming ? 'upcoming' : 'live';
      const logo = normalizeUrl(item.thumbnail || item.cover_image, 'assets/logo.jpg');
      const desc = stripHtml(item.description || '').slice(0, 220);

      return {
        id: `hackerearth-${toSafeSlug(item.title)}`,
        source: 'HackerEarth',
        title: stripHtml(item.title),
        organizer: 'HackerEarth',
        logo,
        coverImage: normalizeUrl(item.cover_image, ''),
        status,
        statusLabel: status === 'upcoming' ? 'Upcoming' : 'Live',
        mode: 'Online',
        location: 'Global Virtual',
        totalPrizePool: 0,
        currency: '$',
        participantsCount: 0,
        featured: false,
        tags: uniqueStrings([item.challenge_type || '', item.college ? 'Students' : 'Open', 'HackerEarth'], 4),
        shortTeaser: desc || `Live hackathon hosted on HackerEarth. Ends ${item.end_date || 'soon'}.`,
        timelines: {
          registrationDeadline: endDate.toISOString(),
          revealDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate.toISOString() : new Date(now).toISOString(),
          submissionDeadline: endDate.toISOString(),
          winnerAnnouncement: null
        },
        eligibility: {
          minAge: 18,
          allowedRoles: item.college ? ['Students'] : ['Students', 'Professionals', 'Developers'],
          teamSizeMin: 1,
          teamSizeMax: 4,
          geography: 'Global',
          studentOnly: Boolean(item.college),
          prerequisites: 'Register with a HackerEarth account.'
        },
        tracks: [],
        judges: [],
        rules: {
          repoRequirement: 'Check submission guidelines on HackerEarth',
          demoVideoMaxSecs: null,
          liveUrlRequired: null,
          slideDeckRequired: null,
          codeFreshness: 'See official HackerEarth rules.'
        },
        winningPlaybook: {
          techStackRecommendation: 'Verify allowed languages/frameworks on the official challenge page.',
          proTips: [
            'Check the exact theme and judging rubric on HackerEarth before scoping your MVP.'
          ]
        },
        registrationUrl: regUrl,
        submissionUrl: regUrl
      };
    })
    .filter(Boolean);
}

async function fetchHackClub() {
  const url = 'https://hackathons.hackclub.com/api/events/upcoming';
  const list = await fetchJson(url);
  if (!Array.isArray(list)) return [];
  const now = Date.now();

  return list
    .filter(item => item && item.name && item.website)
    .map(item => {
      const regUrl = normalizeUrl(item.website);
      if (!regUrl) return null;

      const startDate = item.start ? new Date(item.start) : null;
      const endDate = item.end ? new Date(item.end) : null;
      if (!endDate || Number.isNaN(endDate.getTime()) || endDate.getTime() < now) {
        return null;
      }

      const mode = item.virtual ? 'Online' : item.hybrid ? 'Hybrid' : 'In-Person';
      const locParts = [item.city, item.state, item.country].filter(Boolean);
      const location = mode === 'Online' ? 'Global Virtual' : (locParts.join(', ') || 'See event website');
      const status = startDate && !Number.isNaN(startDate.getTime()) && startDate.getTime() > now ? 'upcoming' : 'live';
      const logo = normalizeUrl(item.logo, 'assets/logo.jpg');
      const cover = normalizeUrl(item.banner, '');

      return {
        id: `hackclub-${item.id || toSafeSlug(item.name)}`,
        source: 'HackClub',
        title: stripHtml(item.name),
        organizer: item.mlhAssociated ? 'Hack Club · MLH Member' : 'Hack Club Community',
        logo,
        coverImage: cover,
        status,
        statusLabel: status === 'upcoming' ? 'Upcoming' : 'Live',
        mode,
        location,
        totalPrizePool: 0,
        currency: '$',
        participantsCount: 0,
        featured: Boolean(item.mlhAssociated),
        tags: uniqueStrings(['Students', item.mlhAssociated ? 'MLH' : '', item.apac ? 'APAC' : '', 'HackClub'], 4),
        shortTeaser: `Community student hackathon${location !== 'Global Virtual' ? ` in ${location}` : ' held online'}${item.mlhAssociated ? ' (MLH-associated)' : ''}.`,
        timelines: {
          registrationDeadline: endDate.toISOString(),
          revealDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate.toISOString() : new Date(now).toISOString(),
          submissionDeadline: endDate.toISOString(),
          winnerAnnouncement: null
        },
        eligibility: {
          minAge: 13,
          allowedRoles: ['High School & Student Builders'],
          teamSizeMin: 1,
          teamSizeMax: 4,
          geography: mode === 'Online' ? 'Global' : location,
          studentOnly: true,
          prerequisites: 'See event website for age and registration requirements.'
        },
        tracks: [],
        judges: [],
        rules: {
          repoRequirement: 'See official event website',
          demoVideoMaxSecs: null,
          liveUrlRequired: null,
          slideDeckRequired: null,
          codeFreshness: 'Built during the hackathon event window.'
        },
        winningPlaybook: {
          techStackRecommendation: 'Build fast with web or hardware stacks suited to the event duration.',
          proTips: [
            'RSVP early for travel grants or workshop schedules if attending in person.'
          ]
        },
        registrationUrl: regUrl,
        submissionUrl: regUrl
      };
    })
    .filter(Boolean);
}

function buildTickerUpdates(events, sourceCounts) {
  const ticker = [];
  const total = events.length;
  const activeSources = Object.entries(sourceCounts)
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `${name} (${count})`)
    .join(' · ');

  ticker.push({
    tag: 'SYNC',
    text: `Indexed ${total} live & upcoming hackathons across ${activeSources}`,
    time: 'Live'
  });

  const topPrize = [...events]
    .filter(e => e.totalPrizePool > 0)
    .sort((a, b) => getNormalizedUsd(b.totalPrizePool, b.currency) - getNormalizedUsd(a.totalPrizePool, a.currency))
    .slice(0, 3);

  for (const h of topPrize) {
    ticker.push({
      tag: h.source.toUpperCase(),
      text: `${h.title} — ${h.currency}${h.totalPrizePool.toLocaleString()} pool`,
      time: h.mode
    });
  }

  const closingSoon = [...events]
    .filter(e => e.status === 'live')
    .sort((a, b) => new Date(a.timelines.submissionDeadline) - new Date(b.timelines.submissionDeadline))
    .slice(0, 2);

  for (const h of closingSoon) {
    const d = new Date(h.timelines.submissionDeadline);
    const label = Number.isNaN(d.getTime()) ? 'Soon' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    ticker.push({
      tag: 'CLOSING',
      text: `${h.title} deadline on ${label}`,
      time: h.source
    });
  }

  return ticker;
}

function deduplicateEvents(events) {
  const seenKey = new Set();
  const seenUrl = new Set();
  const out = [];
  for (const ev of events) {
    const key = `${ev.source}:${ev.title.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    const normUrl = ev.registrationUrl.replace(/\/+$/, '').toLowerCase();
    if (seenKey.has(key) || (normUrl && seenUrl.has(normUrl))) continue;
    seenKey.add(key);
    if (normUrl) seenUrl.add(normUrl);
    out.push(ev);
  }
  return out;
}

function loadExistingEvents(dataPath) {
  try {
    if (!fs.existsSync(dataPath)) return [];
    const ctx = { window: {} };
    vm.runInNewContext(fs.readFileSync(dataPath, 'utf8'), ctx);
    return Array.isArray(ctx.window.HACKATHONS_DATA) ? ctx.window.HACKATHONS_DATA : [];
  } catch {
    return [];
  }
}

async function runLiveUpdater() {
  const nowIso = new Date().toISOString();
  const outputPath = path.join(__dirname, 'data.js');

  const results = await Promise.allSettled([
    fetchDevpost(),
    fetchUnstop(),
    fetchDevfolio(),
    fetchHackerEarth(),
    fetchHackClub()
  ]);

  const sourceCounts = Object.fromEntries(SOURCE_NAMES.map(n => [n, 0]));
  let combined = [];

  results.forEach((res, idx) => {
    const name = SOURCE_NAMES[idx];
    if (res.status === 'fulfilled') {
      sourceCounts[name] = res.value.length;
      combined.push(...res.value);
      console.log(`  [ok] ${name}: ${res.value.length} events`);
    } else {
      console.warn(`  [warn] ${name} fetch failed: ${res.reason?.message || res.reason}`);
    }
  });

  combined = deduplicateEvents(combined);

  for (const name of SOURCE_NAMES) {
    sourceCounts[name] = combined.filter(e => e.source === name).length;
  }

  if (combined.length === 0) {
    const existing = loadExistingEvents(outputPath);
    if (existing.length > 0) {
      console.warn('All upstream sources failed; preserving existing data.js without overwriting.');
      return;
    }
    throw new Error('All upstream sources failed and no existing data.js is available.');
  }

  // Sort: live first, then highest USD-normalized prize, then soonest deadline
  combined.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'live' ? -1 : 1;
    const prizeDiff = getNormalizedUsd(b.totalPrizePool, b.currency) - getNormalizedUsd(a.totalPrizePool, a.currency);
    if (prizeDiff !== 0) return prizeDiff;
    return new Date(a.timelines?.submissionDeadline || 0).getTime() - new Date(b.timelines?.submissionDeadline || 0).getTime();
  });

  const ticker = buildTickerUpdates(combined, sourceCounts);
  const meta = {
    lastUpdated: nowIso,
    totalCount: combined.length,
    sources: sourceCounts
  };

  const summary = Object.entries(sourceCounts).map(([k, v]) => `${k} (${v})`).join(', ');
  const dataJsContent = `// Generated by Hackathon Hunters Live Updater at ${nowIso}
// Sources: ${summary}

window.DATA_META = ${JSON.stringify(meta)};
window.HACKATHONS_DATA = ${JSON.stringify(combined)};
window.LIVE_TICKER_UPDATES = ${JSON.stringify(ticker)};
`;

  fs.writeFileSync(outputPath, dataJsContent, 'utf-8');
  console.log(`Updated data.js with ${combined.length} live hackathons at ${nowIso}`);
}

runLiveUpdater().catch(err => {
  console.error('Updater failed:', err);
  process.exit(1);
});

'use strict';
/**
 * Seed script — loads historical bid data (from PS1 dataset screenshot),
 * capability library, and evaluation criteria into MongoDB, then syncs
 * capabilities to the vector store.
 *
 * Run: node seed.js
 */
require('dotenv').config();
const mongoose = require('mongoose');
const config = require('./src/config');

// Models
const HistoricalBid = require('./src/models/HistoricalBid');
const Capability = require('./src/models/Capability');
const { upsertVectors } = require('./src/db/vectorStore');

// ── PS1 Bid History Dataset (from screenshot — 26 visible rows + extended) ───
const HISTORICAL_BIDS = [
  { bidId:'BID-0001', name:'FWO',    department:'Ministry of Defence',           sector:'Construction',  budget:'PKR 22M',  budgetValue:22,  bidStatus:'success', score:92, responseTimeHrs:94,  compliancePct:75, docPages:144, gapsFound:2, bidManager:'Sara Malik',    submissionDate:'2025-02-22' },
  { bidId:'BID-0002', name:'NLC',    department:'National Logistics Cell',        sector:'Construction',  budget:'PKR 312M', budgetValue:312, bidStatus:'success', score:72, responseTimeHrs:32,  compliancePct:61, docPages:77,  gapsFound:3, bidManager:'Usman Raza',    submissionDate:'2025-04-30' },
  { bidId:'BID-0003', name:'PIMS',   department:'Ministry of Health',             sector:'IT Services',   budget:'PKR 297M', budgetValue:297, bidStatus:'failure', score:57, responseTimeHrs:163, compliancePct:86, docPages:142, gapsFound:7, bidManager:'Nadia Ahmed',   submissionDate:'2025-10-29' },
  { bidId:'BID-0004', name:'OGDCL',  department:'Ministry of Energy',             sector:'Energy',        budget:'PKR 424M', budgetValue:424, bidStatus:'failure', score:45, responseTimeHrs:64,  compliancePct:87, docPages:204, gapsFound:4, bidManager:'Bilal Sheikh',  submissionDate:'2025-03-21' },
  { bidId:'BID-0005', name:'HEC',    department:'Higher Education Commission',    sector:'Healthcare',    budget:'PKR 500M', budgetValue:500, bidStatus:'success', score:93, responseTimeHrs:110, compliancePct:66, docPages:77,  gapsFound:6, bidManager:'Hira Noor',     submissionDate:'2025-02-19' },
  { bidId:'BID-0006', name:'Jazz',   department:'Ministry of IT',                 sector:'Education',     budget:'PKR 443M', budgetValue:443, bidStatus:'failure', score:67, responseTimeHrs:91,  compliancePct:62, docPages:403, gapsFound:7, bidManager:'Tariq Mehmood', submissionDate:'2025-10-02' },
  { bidId:'BID-0007', name:'SBP',    department:'State Bank of Pakistan',         sector:'Construction',  budget:'PKR 482M', budgetValue:482, bidStatus:'failure', score:69, responseTimeHrs:44,  compliancePct:95, docPages:180, gapsFound:5, bidManager:'Zara Hussain',  submissionDate:'2025-10-23' },
  { bidId:'BID-0008', name:'WAPDA',  department:'Ministry of Water & Power',      sector:'Healthcare',    budget:'PKR 370M', budgetValue:370, bidStatus:'failure', score:49, responseTimeHrs:35,  compliancePct:74, docPages:425, gapsFound:4, bidManager:'Kamran Ali',    submissionDate:'2025-02-10' },
  { bidId:'BID-0009', name:'CDA',    department:'Capital Development Authority',  sector:'Healthcare',    budget:'PKR 453M', budgetValue:453, bidStatus:'failure', score:51, responseTimeHrs:121, compliancePct:77, docPages:262, gapsFound:5, bidManager:'Faiza Iqbal',   submissionDate:'2025-03-25' },
  { bidId:'BID-0010', name:'PIA',    department:'Ministry of Aviation',           sector:'Education',     budget:'PKR 191M', budgetValue:191, bidStatus:'failure', score:58, responseTimeHrs:92,  compliancePct:64, docPages:341, gapsFound:2, bidManager:'Asif Khan',     submissionDate:'2025-10-01' },
  { bidId:'BID-0011', name:'ERRA',   department:'Earthquake Reconstruction',      sector:'Healthcare',    budget:'PKR 93M',  budgetValue:93,  bidStatus:'success', score:74, responseTimeHrs:121, compliancePct:77, docPages:357, gapsFound:8, bidManager:'Sara Malik',    submissionDate:'2025-04-23' },
  { bidId:'BID-0012', name:'NESPAK', department:'Ministry of Planning',           sector:'Education',     budget:'PKR 441M', budgetValue:441, bidStatus:'success', score:94, responseTimeHrs:38,  compliancePct:74, docPages:450, gapsFound:0, bidManager:'Usman Raza',    submissionDate:'2025-06-11' },
  { bidId:'BID-0013', name:'PAF',    department:'Pakistan Air Force',             sector:'Telecom',       budget:'PKR 147M', budgetValue:147, bidStatus:'failure', score:49, responseTimeHrs:78,  compliancePct:96, docPages:397, gapsFound:5, bidManager:'Nadia Ahmed',   submissionDate:'2025-04-19' },
  { bidId:'BID-0014', name:'PEMRA',  department:'Ministry of Information',        sector:'Finance',       budget:'PKR 212M', budgetValue:212, bidStatus:'success', score:86, responseTimeHrs:141, compliancePct:69, docPages:165, gapsFound:2, bidManager:'Bilal Sheikh',  submissionDate:'2025-05-07' },
  { bidId:'BID-0015', name:'BISP',   department:'Ministry of Social Protection',  sector:'Energy',        budget:'PKR 392M', budgetValue:392, bidStatus:'success', score:82, responseTimeHrs:133, compliancePct:97, docPages:234, gapsFound:5, bidManager:'Hira Noor',     submissionDate:'2025-04-23' },
  { bidId:'BID-0016', name:'PSO',    department:'Ministry of Energy',             sector:'Logistics',     budget:'PKR 270M', budgetValue:270, bidStatus:'success', score:76, responseTimeHrs:47,  compliancePct:63, docPages:86,  gapsFound:2, bidManager:'Tariq Mehmood', submissionDate:'2025-11-18' },
  { bidId:'BID-0017', name:'NBP',    department:'National Bank of Pakistan',      sector:'Logistics',     budget:'PKR 415M', budgetValue:415, bidStatus:'success', score:88, responseTimeHrs:132, compliancePct:98, docPages:62,  gapsFound:6, bidManager:'Zara Hussain',  submissionDate:'2025-07-15' },
  { bidId:'BID-0018', name:'NEPRA',  department:'Ministry of Energy',             sector:'Finance',       budget:'PKR 280M', budgetValue:280, bidStatus:'failure', score:61, responseTimeHrs:165, compliancePct:60, docPages:378, gapsFound:1, bidManager:'Kamran Ali',    submissionDate:'2025-12-16' },
  { bidId:'BID-0019', name:'NDMA',   department:'National Disaster Management',   sector:'Energy',        budget:'PKR 403M', budgetValue:403, bidStatus:'success', score:86, responseTimeHrs:111, compliancePct:67, docPages:180, gapsFound:6, bidManager:'Faiza Iqbal',   submissionDate:'2025-03-22' },
  { bidId:'BID-0020', name:'PTCL',   department:'Ministry of IT',                 sector:'Finance',       budget:'PKR 11M',  budgetValue:11,  bidStatus:'success', score:91, responseTimeHrs:91,  compliancePct:92, docPages:420, gapsFound:2, bidManager:'Asif Khan',     submissionDate:'2025-09-17' },
  { bidId:'BID-0021', name:'FWO',    department:'Ministry of Defence',            sector:'Construction',  budget:'PKR 455M', budgetValue:455, bidStatus:'success', score:85, responseTimeHrs:100, compliancePct:100,docPages:289, gapsFound:3, bidManager:'Sara Malik',    submissionDate:'2025-03-20' },
  { bidId:'BID-0022', name:'NLC',    department:'National Logistics Cell',        sector:'Education',     budget:'PKR 400M', budgetValue:400, bidStatus:'failure', score:55, responseTimeHrs:162, compliancePct:93, docPages:30,  gapsFound:5, bidManager:'Usman Raza',    submissionDate:'2025-09-08' },
  { bidId:'BID-0023', name:'PIMS',   department:'Ministry of Health',             sector:'IT Services',   budget:'PKR 67M',  budgetValue:67,  bidStatus:'failure', score:68, responseTimeHrs:102, compliancePct:75, docPages:59,  gapsFound:3, bidManager:'Nadia Ahmed',   submissionDate:'2025-10-18' },
  { bidId:'BID-0024', name:'OGDCL',  department:'Ministry of Energy',             sector:'Construction',  budget:'PKR 53M',  budgetValue:53,  bidStatus:'success', score:91, responseTimeHrs:148, compliancePct:64, docPages:419, gapsFound:8, bidManager:'Bilal Sheikh',  submissionDate:'2025-03-06' },
  { bidId:'BID-0025', name:'HEC',    department:'Higher Education Commission',    sector:'Logistics',     budget:'PKR 347M', budgetValue:347, bidStatus:'success', score:75, responseTimeHrs:164, compliancePct:70, docPages:165, gapsFound:8, bidManager:'Hira Noor',     submissionDate:'2025-11-07' },
  { bidId:'BID-0026', name:'Jazz',   department:'Ministry of IT',                 sector:'Telecom',       budget:'PKR 118M', budgetValue:118, bidStatus:'success', score:79, responseTimeHrs:75,  compliancePct:79, docPages:234, gapsFound:5, bidManager:'Tariq Mehmood', submissionDate:'2025-08-13' },
  // Additional records to strengthen historical coverage
  { bidId:'BID-0027', name:'NLC',    department:'National Logistics Cell',        sector:'Logistics',     budget:'PKR 312M', budgetValue:312, bidStatus:'success', score:80, responseTimeHrs:48,  compliancePct:88, docPages:95,  gapsFound:2, bidManager:'Zara Hussain',  submissionDate:'2025-05-20' },
  { bidId:'BID-0028', name:'FWO',    department:'Ministry of Defence',            sector:'IT Services',   budget:'PKR 180M', budgetValue:180, bidStatus:'success', score:83, responseTimeHrs:72,  compliancePct:91, docPages:112, gapsFound:1, bidManager:'Faiza Iqbal',   submissionDate:'2025-07-04' },
  { bidId:'BID-0029', name:'PTCL',   department:'Ministry of IT',                 sector:'Logistics',     budget:'PKR 260M', budgetValue:260, bidStatus:'success', score:77, responseTimeHrs:55,  compliancePct:82, docPages:88,  gapsFound:3, bidManager:'Asif Khan',     submissionDate:'2025-06-30' },
  { bidId:'BID-0030', name:'PSO',    department:'Ministry of Energy',             sector:'Logistics',     budget:'PKR 320M', budgetValue:320, bidStatus:'failure', score:62, responseTimeHrs:130, compliancePct:58, docPages:200, gapsFound:6, bidManager:'Sara Malik',    submissionDate:'2025-08-01' },
];

// ── Capability Library (relevant to NLC RFP: logistics + IT + telecom) ────────
const CAPABILITIES = [
  {
    title: 'Smart Port Logistics Platform',
    sector: 'Logistics',
    description: 'Built an IoT-integrated cargo tracking platform for a major seaport authority, processing 2M+ container events per day with real-time dashboard reporting and Kafka-based telemetry ingestion.',
    certifications: ['ISO 27001', 'SOC 2 Type II'],
    yearCompleted: 2022, contractValue: 5100000, durationMonths: 20, clientType: 'government',
    keywords: ['IoT', 'cargo', 'telemetry', 'Kafka', 'real-time', 'tracking', 'logistics', 'geofencing'],
  },
  {
    title: 'Fleet Management System — Transport Authority',
    sector: 'Logistics',
    description: 'Implemented GPS-enabled fleet management for a national transport authority covering 3,400 vehicles with fuel monitoring, maintenance alerts, driver behaviour analytics, and multi-SIM failover for remote zones.',
    certifications: ['ISO 9001', 'PMP'],
    yearCompleted: 2023, contractValue: 3700000, durationMonths: 18, clientType: 'government',
    keywords: ['fleet', 'GPS', 'vehicles', 'telematics', 'multi-SIM', 'transport', 'real-time', 'satellite'],
  },
  {
    title: 'Cloud ERP for Logistics Conglomerate',
    sector: 'IT Services',
    description: 'Delivered a full Azure-based ERP migration covering 8 countries with supply chain modules, customs automation, and ISO 27001-compliant data residency in localized data centres.',
    certifications: ['Microsoft Gold Partner', 'ISO 27001'],
    yearCompleted: 2024, contractValue: 3200000, durationMonths: 18, clientType: 'private',
    keywords: ['ERP', 'cloud', 'Azure', 'supply chain', 'logistics', 'data residency', 'ISO 27001'],
  },
  {
    title: 'Cybersecurity Audit — National Bank',
    sector: 'IT Services',
    description: 'Conducted comprehensive VAPT and ISO 27001 gap analysis for a central bank covering 120+ systems. Delivered HSM integration design for secure key management and end-to-end encryption of transaction logs.',
    certifications: ['CISSP', 'CEH', 'ISO 27001'],
    yearCompleted: 2024, contractValue: 900000, durationMonths: 6, clientType: 'government',
    keywords: ['cybersecurity', 'VAPT', 'ISO 27001', 'HSM', 'encryption', 'RBAC', 'key management', 'audit'],
  },
  {
    title: 'Government Payroll Automation',
    sector: 'IT Services',
    description: 'Automated payroll for 45,000 civil servants across 6 ministries, reducing processing time by 70% with CMMI Level 3 processes and PMP-led delivery.',
    certifications: ['ISO 9001', 'CMMI Level 3', 'PMP'],
    yearCompleted: 2023, contractValue: 2800000, durationMonths: 14, clientType: 'government',
    keywords: ['payroll', 'automation', 'government', 'PMP', 'ISO 9001', 'civil service'],
  },
  {
    title: 'National Highway Procurement System',
    sector: 'Construction',
    description: 'Designed and implemented a 450km national highway digital procurement tracking system for Ministry of Public Works. Managed multi-contractor coordination across 12 regions under FIDIC terms.',
    certifications: ['ISO 9001', 'PMP', 'FIDIC'],
    yearCompleted: 2023, contractValue: 8500000, durationMonths: 24, clientType: 'government',
    keywords: ['highway', 'construction', 'procurement', 'FIDIC', 'infrastructure', 'multi-region'],
  },
  {
    title: 'Telecom Backhaul Infrastructure — Remote Zones',
    sector: 'Logistics',
    description: 'Deployed satellite + fibre hybrid backhaul network across 140 remote sites for a national logistics operator. Achieved 99.8% uptime with active-active data centre redundancy and MPLS failover.',
    certifications: ['ISO 27001', 'ISO 9001'],
    yearCompleted: 2023, contractValue: 4500000, durationMonths: 22, clientType: 'government',
    keywords: ['telecom', 'backhaul', 'satellite', 'redundancy', 'uptime', 'active-active', 'MPLS', 'remote'],
  },
  {
    title: 'AI Document Processing Platform',
    sector: 'IT Services',
    description: 'Deployed an ML-powered document classification and data extraction platform for an insurance group, processing 500K documents per month with 97% accuracy and zero-downtime cutover from legacy systems.',
    certifications: ['ISO 27001'],
    yearCompleted: 2024, contractValue: 1500000, durationMonths: 12, clientType: 'private',
    keywords: ['AI', 'ML', 'document processing', 'zero-downtime migration', 'cutover', 'legacy', 'automation'],
  },
  {
    title: 'Cold Chain Logistics Optimization',
    sector: 'Logistics',
    description: 'Optimized cold chain distribution routes for a pharmaceutical distributor covering 340 delivery points, reducing spoilage by 35% through predictive routing and real-time vehicle telemetry.',
    certifications: ['GDP', 'ISO 9001'],
    yearCompleted: 2023, contractValue: 1200000, durationMonths: 10, clientType: 'private',
    keywords: ['cold chain', 'routing', 'optimization', 'telemetry', 'distribution', 'logistics'],
  },
  {
    title: 'E-Procurement Portal — 22 Municipalities',
    sector: 'IT Services',
    description: 'Developed a unified e-procurement portal for 22 municipalities with supplier verification, bid submission, contract lifecycle management, and ISO 27001-compliant audit trails.',
    certifications: ['ISO 27001', 'PMP'],
    yearCompleted: 2021, contractValue: 1900000, durationMonths: 16, clientType: 'government',
    keywords: ['e-procurement', 'portal', 'municipalities', 'supplier', 'contract', 'audit', 'PMP'],
  },
];

async function seed() {
  await mongoose.connect(config.mongoUri);
  console.log('[Seed] Connected to MongoDB');

  // Clear existing data
  await Promise.all([
    HistoricalBid.deleteMany({}),
    Capability.deleteMany({}),
  ]);
  console.log('[Seed] Cleared existing records');

  // Insert historical bids
  await HistoricalBid.insertMany(HISTORICAL_BIDS);
  console.log(`[Seed] Inserted ${HISTORICAL_BIDS.length} historical bids`);

  // Insert capabilities
  const caps = await Capability.insertMany(CAPABILITIES);
  console.log(`[Seed] Inserted ${caps.length} capability records`);

  // Sync capabilities to vector store
  console.log('[Seed] Generating embeddings for capability library (this downloads the model on first run)...');
  const vectorRecords = caps.map(cap => ({
    id: cap._id.toString(),
    text: cap.toEmbeddingText(),
    metadata: { sector: cap.sector, clientType: cap.clientType, contractValue: cap.contractValue },
  }));
  await upsertVectors('capability', vectorRecords);
  console.log('[Seed] Capability vectors stored');

  console.log('[Seed] Done. You can now start the server: npm start');
  process.exit(0);
}

seed().catch(err => {
  console.error('[Seed Error]', err);
  process.exit(1);
});

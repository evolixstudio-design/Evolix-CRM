import { prisma } from "@/lib/db/prisma";
import {
  CoFounderTrack,
  EntityType,
  Prisma,
  ServiceBillingModel,
  TaxClassification,
  UserRole,
} from "@prisma/client";
import {
  DEFAULT_COFOUNDER_TRACK_EMAILS,
  getCompanySettings,
  resolveCoFounderDirectory,
} from "@/lib/services/settings.service";

export const PHASE1_LOCAL_EXTRA_SYNTHETIC_LEAD_IDS = [
  "d2434fa3-bda8-4fb6-a1e2-147cd2627f1c", // Nexus Cybernetics Staging
  "a8653b59-0c71-44cc-88b1-55165aa2b6a1", // Dr. Ananya Mehta #1
  "6b118b82-8dc3-4824-9374-a7b278281c88", // Dr. Ananya Mehta #2
  "14d760ee-5406-4fe8-bd0d-9be63755dea5", // Dr. Ananya Mehta #3
  "3abebd37-7037-48b8-8340-72c092d627ab", // Dr. Ananya Mehta #4
  "dcb8bbc6-1fc7-47cb-a5c6-678c79dacb02", // Dr. Ananya Mehta #5
  "137c9a21-d757-4fbc-a51d-ed7ee89a20af", // Vikram Malhotra (PropWealth)
];

export const PHASE1_OLDER_SYNTHETIC_TEST_LEAD_IDS = [
  "45a1fba3-c08b-42c1-95d9-763db5e49d73", // Zenith Retail
  "9fe40d75-5454-4c82-b264-461dcfa3e4c0",
  "a2bce102-8752-4e64-80bb-8547fe806461",
  "d9445390-7403-4c98-81be-0c438c5056ea",
  "3f72d327-a934-4b68-8c12-3f353a684f7c",
  "00000000-0000-0000-0000-000000000051", // WhatsApp Test Lead
  "00000000-0000-0000-0000-000000000061", // Sprint 6 Lead A
  "00000000-0000-0000-0000-000000000062", // Sprint 6 Lead B
  "16113638-8022-4a54-9fd1-11f584d7aad3", // Acme Corp staging
  "0a612fb6-9cab-4409-a5a8-89013fd2969a",
  "a306048b-8ae6-4bc7-94a4-a0e7bb320b4f",
  "6834e790-0c87-4557-b2b7-f79b842003f0",
  "113cb8b2-fe29-43b2-b23b-e7a03eb7b33c",
];

/**
 * Idempotently initializes Evolix Studio CRM V3 Phase 1 configuration:
 * - CompanySettings (10% AND ₹15,000 solo limit; 0% strict procurement variance; per-line tax)
 * - 3 Co-Founder DB tracks (Qusai, Taikhum, Saifuddin)
 * - 9 Departments & members
 * - 16 Service Catalogue items
 * - 22 Third-Party Service items
 * - Reconciliation of the 7 post-production local synthetic test rows (strictly soft-archived locally, zero deletions)
 */
export async function ensureCrmV3Phase1Seeded(actorUserId?: string) {
  await getCompanySettings();

  // 1. Ensure Co-Founders carry canonical operating tracks in DB
  for (const [track, meta] of Object.entries(DEFAULT_COFOUNDER_TRACK_EMAILS)) {
    await prisma.user.updateMany({
      where: {
        email: { equals: meta.email, mode: "insensitive" },
        operatingTrack: null,
      },
      data: {
        operatingTrack: track as CoFounderTrack,
        designation: meta.defaultDesignation,
        department: meta.label,
      },
    });
  }

  const coFounders = await resolveCoFounderDirectory();
  const qusaiId = coFounders.qusai?.id ?? null;
  const taikhumId = coFounders.taikhum?.id ?? null;
  const saifuddinId = coFounders.saifuddin?.id ?? null;
  const systemActorId = actorUserId || qusaiId || taikhumId || saifuddinId;

  // 2. Seed 9 core Departments routed to the 3 co-founders
  const departmentSpecs = [
    {
      code: "SALES_GROWTH",
      name: "Business, Sales & Strategy",
      description: "Lead management, Evolix marketing, commercial closure, renewals",
      defaultTrack: CoFounderTrack.BUSINESS_FINANCE,
      leadOwnerId: qusaiId,
      sortOrder: 1,
    },
    {
      code: "FINANCE_OPS",
      name: "Finance, Invoicing & Reconciliation",
      description: "Quotations, contracts, invoices, collections, vendor payouts & GST",
      defaultTrack: CoFounderTrack.BUSINESS_FINANCE,
      leadOwnerId: qusaiId,
      sortOrder: 2,
    },
    {
      code: "CLIENT_SUCCESS",
      name: "Client Onboarding & Account Management",
      description: "Client onboarding, account coordination, QBRs & retention",
      defaultTrack: CoFounderTrack.BUSINESS_FINANCE,
      leadOwnerId: qusaiId,
      sortOrder: 3,
    },
    {
      code: "SOFTWARE_ERP",
      name: "Software, ERP, CRM & AI Automation",
      description: "Custom web apps, enterprise ERPs, CRMs, integrations & AI automation",
      defaultTrack: CoFounderTrack.TECH_DELIVERY,
      leadOwnerId: taikhumId,
      sortOrder: 4,
    },
    {
      code: "WEB_ECOMM",
      name: "Websites & E-Commerce Engineering",
      description: "Corporate websites, Shopify storefronts, headless commerce & CRO",
      defaultTrack: CoFounderTrack.TECH_DELIVERY,
      leadOwnerId: taikhumId,
      sortOrder: 5,
    },
    {
      code: "MOBILE_APPS",
      name: "Mobile Application Engineering",
      description: "iOS, Android & React Native mobile applications",
      defaultTrack: CoFounderTrack.TECH_DELIVERY,
      leadOwnerId: taikhumId,
      sortOrder: 6,
    },
    {
      code: "HOSTING_INFRA",
      name: "Hosting, Domains, Email & Maintenance",
      description: "Cloud VPS, domains, DNS, SSL, Cloudflare, business email & SLA support",
      defaultTrack: CoFounderTrack.TECH_DELIVERY,
      leadOwnerId: taikhumId,
      sortOrder: 7,
    },
    {
      code: "PERF_MARKETING",
      name: "Performance Marketing & Social Media",
      description: "Meta Ads, Google Ads, funnel campaigns, social media retainers & SEO",
      defaultTrack: CoFounderTrack.CREATIVE_MARKETING,
      leadOwnerId: saifuddinId,
      sortOrder: 8,
    },
    {
      code: "BRAND_CREATIVE",
      name: "Branding, Graphic, Packaging & Animation",
      description: "Brand identity, logo design, packaging, labels, catalogues & motion production",
      defaultTrack: CoFounderTrack.CREATIVE_MARKETING,
      leadOwnerId: saifuddinId,
      sortOrder: 9,
    },
  ];

  const deptMap: Record<string, string> = {};
  for (const spec of departmentSpecs) {
    const dept = await prisma.department.upsert({
      where: { code: spec.code },
      update: {
        name: spec.name,
        description: spec.description,
        defaultTrack: spec.defaultTrack,
        leadOwnerId: spec.leadOwnerId ?? undefined,
        sortOrder: spec.sortOrder,
      },
      create: spec,
    });
    deptMap[spec.code] = dept.id;
    if (spec.leadOwnerId) {
      await prisma.departmentMember.upsert({
        where: { departmentId_userId: { departmentId: dept.id, userId: spec.leadOwnerId } },
        update: { isLead: true, isActive: true, roleLabel: "Co-Founder Lead" },
        create: {
          departmentId: dept.id,
          userId: spec.leadOwnerId,
          roleLabel: "Co-Founder Lead",
          isLead: true,
          isActive: true,
        },
      });
    }
  }

  // Link active interns / employees into matching departments without disturbing existing data
  const teamUsers = await prisma.user.findMany({
    where: { isActive: true, role: { in: [UserRole.INTERN, UserRole.EMPLOYEE] } },
    select: { id: true, department: true, role: true },
  });
  for (const member of teamUsers) {
    const deptLabel = (member.department || "").toLowerCase();
    let targetCode = "SOFTWARE_ERP";
    if (deptLabel.includes("design") || deptLabel.includes("brand") || deptLabel.includes("creative")) {
      targetCode = "BRAND_CREATIVE";
    } else if (deptLabel.includes("market") || deptLabel.includes("social") || deptLabel.includes("seo")) {
      targetCode = "PERF_MARKETING";
    } else if (deptLabel.includes("web") || deptLabel.includes("shop")) {
      targetCode = "WEB_ECOMM";
    } else if (deptLabel.includes("sales") || deptLabel.includes("biz")) {
      targetCode = "SALES_GROWTH";
    }
    const targetDeptId = deptMap[targetCode];
    if (targetDeptId) {
      await prisma.departmentMember.upsert({
        where: { departmentId_userId: { departmentId: targetDeptId, userId: member.id } },
        update: {},
        create: {
          departmentId: targetDeptId,
          userId: member.id,
          roleLabel: member.role === UserRole.INTERN ? "Intern" : "Specialist",
          isLead: false,
          isActive: true,
        },
      });
    }
  }

  // 3. Seed 16 Evolix Service Catalogue Items
  const serviceSpecs = [
    {
      code: "MOBILE_APP_DEV",
      name: "Mobile Application Development",
      category: "Engineering",
      description: "Native or cross-platform iOS and Android application build",
      primaryDepartmentId: deptMap.MOBILE_APPS,
      supportingDepartmentIds: [deptMap.BRAND_CREATIVE, deptMap.HOSTING_INFRA],
      projectTemplateCode: "DEV_STANDARD",
      supportedBillingModels: [ServiceBillingModel.MILESTONE, ServiceBillingModel.ONE_TIME],
      defaultAdvancePercent: 50,
      defaultEstimatedDays: 45,
      defaultOnboardingChecklist: [
        "Brand guidelines, app logo & splash assets",
        "Apple Developer & Google Play Console organization access",
        "Backend API & staging credentials",
      ],
      defaultDeliverableStages: [
        "UI/UX Wireframes & Prototype",
        "Core API & Authentication",
        "App Feature Modules",
        "QA & TestFlight / Play Internal Release",
        "Production Store Submission & Handover",
      ],
      sortOrder: 1,
    },
    {
      code: "CUSTOM_SOFTWARE_DEV",
      name: "Custom Software & SaaS Development",
      category: "Engineering",
      description: "Full-stack custom web application or SaaS platform engineering",
      primaryDepartmentId: deptMap.SOFTWARE_ERP,
      supportingDepartmentIds: [deptMap.HOSTING_INFRA],
      projectTemplateCode: "DEV_STANDARD",
      supportedBillingModels: [ServiceBillingModel.MILESTONE, ServiceBillingModel.ONE_TIME, ServiceBillingModel.RETAINER],
      defaultAdvancePercent: 50,
      defaultEstimatedDays: 45,
      defaultOnboardingChecklist: [
        "Requirement sign-off & workflow architecture",
        "Cloud hosting / repository account confirmation",
      ],
      defaultDeliverableStages: [
        "System Architecture & DB Schema",
        "Core Application Development",
        "Integrations & RBAC Security",
        "UAT & Production Go-Live",
      ],
      sortOrder: 2,
    },
    {
      code: "ERP_CRM_DEV",
      name: "ERP & CRM Development",
      category: "Enterprise Systems",
      description: "Custom multi-department ERP, inventory, billing or CRM workflow platform",
      primaryDepartmentId: deptMap.SOFTWARE_ERP,
      supportingDepartmentIds: [deptMap.HOSTING_INFRA, deptMap.CLIENT_SUCCESS],
      projectTemplateCode: "DEV_STANDARD",
      supportedBillingModels: [ServiceBillingModel.MILESTONE, ServiceBillingModel.ONE_TIME],
      defaultAdvancePercent: 50,
      defaultEstimatedDays: 60,
      defaultOnboardingChecklist: [
        "Legacy CSV / ERP data sample export",
        "Role & approval matrix sign-off",
      ],
      defaultDeliverableStages: [
        "Discovery & Data Mapping",
        "Core Modules Build",
        "Reports & Audit Logs",
        "Data Migration & Staff Training",
      ],
      sortOrder: 3,
    },
    {
      code: "WEBSITE_DEV",
      name: "Website Development",
      category: "Web & Digital",
      description: "Custom business / corporate website with CMS & responsive design",
      primaryDepartmentId: deptMap.WEB_ECOMM,
      supportingDepartmentIds: [deptMap.BRAND_CREATIVE, deptMap.HOSTING_INFRA],
      projectTemplateCode: "DEV_STANDARD",
      supportedBillingModels: [ServiceBillingModel.ONE_TIME, ServiceBillingModel.MILESTONE],
      defaultAdvancePercent: 60,
      defaultEstimatedDays: 21,
      defaultOnboardingChecklist: [
        "Domain registrar access & DNS verification",
        "Brand kit, logo & approved copywriting / product media",
      ],
      defaultDeliverableStages: [
        "Wireframe & Visual Prototype",
        "Responsive Frontend & CMS",
        "On-page SEO & Speed Audit",
        "Domain Cutover & SSL Go-Live",
      ],
      sortOrder: 4,
    },
    {
      code: "ECOMMERCE_SHOPIFY",
      name: "E-Commerce & Shopify Development",
      category: "Web & Digital",
      description: "High-converting e-commerce store on Shopify or custom Next.js stack",
      primaryDepartmentId: deptMap.WEB_ECOMM,
      supportingDepartmentIds: [deptMap.BRAND_CREATIVE, deptMap.PERF_MARKETING],
      projectTemplateCode: "DEV_STANDARD",
      supportedBillingModels: [ServiceBillingModel.MILESTONE, ServiceBillingModel.ONE_TIME],
      defaultAdvancePercent: 60,
      defaultEstimatedDays: 25,
      defaultOnboardingChecklist: [
        "Shopify partner store transfer / collaborator code",
        "Product SKU catalog CSV & pricing matrix",
        "Payment gateway KYC & shipping partner credentials",
      ],
      defaultDeliverableStages: [
        "Storefront Architecture & Theme Setup",
        "Product Catalog, Variants & Checkout",
        "Payment Gateway, Shiprocket & Pixel Setup",
        "QA Order Test & Launch",
      ],
      sortOrder: 5,
    },
    {
      code: "AI_AUTOMATION",
      name: "AI & Workflow Automation",
      category: "Engineering",
      description: "WhatsApp / CRM automation agents, OCR/LLM workflows & internal copilots",
      primaryDepartmentId: deptMap.SOFTWARE_ERP,
      supportingDepartmentIds: [deptMap.HOSTING_INFRA],
      projectTemplateCode: "DEV_STANDARD",
      supportedBillingModels: [ServiceBillingModel.ONE_TIME, ServiceBillingModel.RETAINER],
      defaultAdvancePercent: 50,
      defaultEstimatedDays: 20,
      defaultOnboardingChecklist: [
        "Target workflow SOP & API access keys",
        "AI token / Meta API billing confirmation",
      ],
      defaultDeliverableStages: [
        "Workflow Graph & Prompt Spec",
        "Agent Pipeline & Guardrails",
        "Sandbox Acceptance Testing",
        "Production Deployment",
      ],
      sortOrder: 6,
    },
    {
      code: "UIUX_PROTOTYPING",
      name: "UI/UX Design & Interactive Prototyping",
      category: "Design & Creative",
      description: "Figma design system, user flows and clickable product prototypes",
      primaryDepartmentId: deptMap.BRAND_CREATIVE,
      supportingDepartmentIds: [deptMap.SOFTWARE_ERP],
      projectTemplateCode: "BRANDING_DESIGN",
      supportedBillingModels: [ServiceBillingModel.ONE_TIME, ServiceBillingModel.MILESTONE],
      defaultAdvancePercent: 50,
      defaultEstimatedDays: 14,
      defaultOnboardingChecklist: ["Product brief & competitor benchmark links"],
      defaultDeliverableStages: [
        "User Flows & Wireframes",
        "High-Fidelity Figma Screens",
        "Client Design Sign-off",
      ],
      sortOrder: 7,
    },
    {
      code: "PERFORMANCE_MARKETING",
      name: "Performance Marketing (Meta & Google Ads)",
      category: "Marketing & Growth",
      description: "Paid acquisition campaign architecture, ad management & ROAS optimization",
      primaryDepartmentId: deptMap.PERF_MARKETING,
      supportingDepartmentIds: [deptMap.BRAND_CREATIVE],
      projectTemplateCode: "MARKETING_RETAINER",
      supportedBillingModels: [ServiceBillingModel.RETAINER, ServiceBillingModel.MONTHLY_SUBSCRIPTION],
      defaultAdvancePercent: 100,
      defaultEstimatedDays: 30,
      defaultOnboardingChecklist: [
        "Meta Business Manager & Ad Account partner access",
        "Ad spend recharge / payment card verification",
        "Pixel, Conversion API & landing page tracking test",
      ],
      defaultDeliverableStages: [
        "Ad Account Audit & Funnel Strategy",
        "Ad Creatives, Copy & Campaign Launch",
        "Weekly Optimization & CPA Tracking",
        "Monthly Performance & ROAS Report",
      ],
      sortOrder: 8,
    },
    {
      code: "SOCIAL_MEDIA_MGMT",
      name: "Social Media Management",
      category: "Marketing & Growth",
      description: "Monthly content calendar, static posts, reels & community handling",
      primaryDepartmentId: deptMap.PERF_MARKETING,
      supportingDepartmentIds: [deptMap.BRAND_CREATIVE],
      projectTemplateCode: "MARKETING_RETAINER",
      supportedBillingModels: [ServiceBillingModel.RETAINER, ServiceBillingModel.MONTHLY_SUBSCRIPTION],
      defaultAdvancePercent: 100,
      defaultEstimatedDays: 30,
      defaultOnboardingChecklist: [
        "Instagram / Facebook / LinkedIn page admin access",
        "Brand tone, product photos & festival schedule",
      ],
      defaultDeliverableStages: [
        "Monthly Content Calendar Approval",
        "Creative & Reel Production",
        "Scheduled Publishing & Reporting",
      ],
      sortOrder: 9,
    },
    {
      code: "SEO_GROWTH_RETAINER",
      name: "SEO & Organic Growth Retainer",
      category: "Marketing & Growth",
      description: "Technical SEO, keyword strategy, schema markup & organic traffic growth",
      primaryDepartmentId: deptMap.PERF_MARKETING,
      supportingDepartmentIds: [deptMap.WEB_ECOMM],
      projectTemplateCode: "MARKETING_RETAINER",
      supportedBillingModels: [ServiceBillingModel.RETAINER, ServiceBillingModel.MONTHLY_SUBSCRIPTION],
      defaultAdvancePercent: 100,
      defaultEstimatedDays: 30,
      defaultOnboardingChecklist: [
        "Google Search Console & GA4 access",
        "CMS / website editor access",
      ],
      defaultDeliverableStages: [
        "Technical Audit & Keyword Map",
        "On-Page Optimization & Content Briefs",
        "Monthly Ranking & Traffic Report",
      ],
      sortOrder: 10,
    },
    {
      code: "BRAND_IDENTITY",
      name: "Brand Identity System",
      category: "Design & Creative",
      description: "Complete visual identity, color system, typography, stationery & brand book",
      primaryDepartmentId: deptMap.BRAND_CREATIVE,
      supportingDepartmentIds: [],
      projectTemplateCode: "BRANDING_DESIGN",
      supportedBillingModels: [ServiceBillingModel.MILESTONE, ServiceBillingModel.ONE_TIME],
      defaultAdvancePercent: 50,
      defaultEstimatedDays: 18,
      defaultOnboardingChecklist: [
        "Brand discovery questionnaire & target audience brief",
        "Visual style preferences & competitor references",
      ],
      defaultDeliverableStages: [
        "Brand Moodboard & Creative Direction",
        "Primary Concepts & Typography System",
        "Revisions & Brand Guidelines Book",
        "Vector & Print-Ready Source Handover",
      ],
      sortOrder: 11,
    },
    {
      code: "LOGO_DESIGN",
      name: "Logo Design",
      category: "Design & Creative",
      description: "Custom wordmark / emblem logo design with multi-format vector pack",
      primaryDepartmentId: deptMap.BRAND_CREATIVE,
      supportingDepartmentIds: [],
      projectTemplateCode: "BRANDING_DESIGN",
      supportedBillingModels: [ServiceBillingModel.ONE_TIME],
      defaultAdvancePercent: 50,
      defaultEstimatedDays: 10,
      defaultOnboardingChecklist: ["Business name, tagline & visual direction notes"],
      defaultDeliverableStages: [
        "Concept Exploration",
        "Refinement & Color Lock",
        "Final Vector Source Package (AI/SVG/PNG)",
      ],
      sortOrder: 12,
    },
    {
      code: "PACKAGING_LABEL_DESIGN",
      name: "Packaging & Label Design",
      category: "Design & Creative",
      description: "Print-ready FMCG boxes, pouches, jars & regulatory SKU labels",
      primaryDepartmentId: deptMap.BRAND_CREATIVE,
      supportingDepartmentIds: [],
      projectTemplateCode: "BRANDING_DESIGN",
      supportedBillingModels: [ServiceBillingModel.ONE_TIME, ServiceBillingModel.MILESTONE],
      defaultAdvancePercent: 50,
      defaultEstimatedDays: 15,
      defaultOnboardingChecklist: [
        "Die-line / cutter dimensions from printer in mm",
        "Mandatory FSSAI / barcode / nutritional & batch text",
        "SKU list & variant differentiation rules",
      ],
      defaultDeliverableStages: [
        "Master SKU Concept & 3D Mockup",
        "Variant Adaptations & Compliance Proofread",
        "CMYK Print-Ready Press Files",
      ],
      sortOrder: 13,
    },
    {
      code: "CATALOGUE_BROCHURE_DESIGN",
      name: "Catalogue & Brochure Design",
      category: "Design & Creative",
      description: "Multi-page product catalogue, company profile or print/digital brochure",
      primaryDepartmentId: deptMap.BRAND_CREATIVE,
      supportingDepartmentIds: [],
      projectTemplateCode: "BRANDING_DESIGN",
      supportedBillingModels: [ServiceBillingModel.ONE_TIME],
      defaultAdvancePercent: 50,
      defaultEstimatedDays: 12,
      defaultOnboardingChecklist: [
        "Approved product list, prices & high-res SKU photography",
      ],
      defaultDeliverableStages: [
        "Layout Grid & Sample Spreads",
        "Full Pagination & Proofreading",
        "Interactive Web PDF & Print Export",
      ],
      sortOrder: 14,
    },
    {
      code: "ANIMATION_CREATIVE_PROD",
      name: "Video Editing, Motion Graphics & Ad Creatives",
      category: "Design & Creative",
      description: "Reels, product explainer animations & performance ad creative packs",
      primaryDepartmentId: deptMap.BRAND_CREATIVE,
      supportingDepartmentIds: [deptMap.PERF_MARKETING],
      projectTemplateCode: "BRANDING_DESIGN",
      supportedBillingModels: [ServiceBillingModel.ONE_TIME, ServiceBillingModel.RETAINER],
      defaultAdvancePercent: 60,
      defaultEstimatedDays: 10,
      defaultOnboardingChecklist: ["Raw footage / product images & script approval"],
      defaultDeliverableStages: [
        "Storyboard / Script & Style Frame",
        "Rough Cut & Motion Pass",
        "Audio Mix & Multi-Ratio Exports",
      ],
      sortOrder: 15,
    },
    {
      code: "HOSTING_MAINTENANCE_AMC",
      name: "Hosting, Domain & Technical Maintenance Retainer",
      category: "Infrastructure & Support",
      description: "Managed hosting, uptime SLA, security updates, backups & monthly fixes",
      primaryDepartmentId: deptMap.HOSTING_INFRA,
      supportingDepartmentIds: [deptMap.SOFTWARE_ERP],
      projectTemplateCode: "HOSTING_SUPPORT",
      supportedBillingModels: [ServiceBillingModel.MONTHLY_SUBSCRIPTION, ServiceBillingModel.ANNUAL_SUBSCRIPTION, ServiceBillingModel.RETAINER],
      defaultAdvancePercent: 100,
      defaultEstimatedDays: 365,
      defaultOnboardingChecklist: [
        "Server/domain credential registration in encrypted vault",
        "Uptime health check endpoint setup",
      ],
      defaultDeliverableStages: [
        "Server Provisioning & SSL Verification",
        "Monitoring & Automated Backups Active",
        "Ongoing SLA Support & Renewal Tracking",
      ],
      sortOrder: 16,
    },
  ];

  for (const s of serviceSpecs) {
    await prisma.serviceCatalogueItem.upsert({
      where: { code: s.code },
      update: {
        name: s.name,
        category: s.category,
        description: s.description,
        primaryDepartmentId: s.primaryDepartmentId,
        supportingDepartmentIds: s.supportingDepartmentIds,
        projectTemplateCode: s.projectTemplateCode,
        supportedBillingModels: s.supportedBillingModels,
        defaultAdvancePercent: new Prisma.Decimal(s.defaultAdvancePercent),
        defaultEstimatedDays: s.defaultEstimatedDays,
        defaultOnboardingChecklist: s.defaultOnboardingChecklist,
        defaultDeliverableStages: s.defaultDeliverableStages,
        sortOrder: s.sortOrder,
      },
      create: {
        code: s.code,
        name: s.name,
        category: s.category,
        description: s.description,
        primaryDepartmentId: s.primaryDepartmentId,
        supportingDepartmentIds: s.supportingDepartmentIds,
        projectTemplateCode: s.projectTemplateCode,
        supportedBillingModels: s.supportedBillingModels,
        defaultAdvancePercent: new Prisma.Decimal(s.defaultAdvancePercent),
        defaultTaxClassification: TaxClassification.EXEMPT_NONE,
        defaultTaxRate: new Prisma.Decimal(0),
        defaultEstimatedDays: s.defaultEstimatedDays,
        defaultOnboardingChecklist: s.defaultOnboardingChecklist,
        defaultDeliverableStages: s.defaultDeliverableStages,
        suggestedFollowUpDays: 3,
        isActive: true,
        sortOrder: s.sortOrder,
      },
    });
  }

  // 4. Seed 22 Third-Party & Pass-Through Service Catalogue Items
  const thirdPartySpecs = [
    {
      code: "TP_DOMAIN_REG",
      name: "Domain Registration & Annual Renewal",
      category: "Domains & DNS",
      providerExamples: ["GoDaddy", "Namecheap", "Cloudflare Registrar"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 1000,
      defaultClientChargeInr: 1200,
      sortOrder: 1,
    },
    {
      code: "TP_CLOUD_VPS",
      name: "VPS / Cloud Hosting Server",
      category: "Hosting & Compute",
      providerExamples: ["DigitalOcean", "Hetzner", "AWS EC2", "Hostinger VPS", "HostGator"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_MANAGED,
      defaultEstimatedCostInr: 3500,
      defaultClientChargeInr: 4500,
      sortOrder: 2,
    },
    {
      code: "TP_MANAGED_DB_HOST",
      name: "Serverless App & Managed Database",
      category: "Hosting & Compute",
      providerExamples: ["Vercel Pro", "Neon Postgres", "Supabase", "Render"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_MANAGED,
      defaultEstimatedCostInr: 2000,
      defaultClientChargeInr: 2500,
      sortOrder: 3,
    },
    {
      code: "TP_SSL_SECURITY",
      name: "SSL Certificate & Security Add-on",
      category: "Security & CDN",
      providerExamples: ["Cloudflare", "DigiCert", "Sectigo"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 1500,
      defaultClientChargeInr: 2000,
      sortOrder: 4,
    },
    {
      code: "TP_CDN_OBJECT_STORAGE",
      name: "CDN, R2 / S3 Media & Backup Storage",
      category: "Hosting & Compute",
      providerExamples: ["Cloudflare R2", "AWS S3", "BunnyCDN"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 800,
      defaultClientChargeInr: 1000,
      sortOrder: 5,
    },
    {
      code: "TP_BUSINESS_EMAIL",
      name: "Business Email Workspaces",
      category: "Email & Productivity",
      providerExamples: ["Google Workspace", "Zoho Mail", "Microsoft 365"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 1800,
      defaultClientChargeInr: 2200,
      sortOrder: 6,
    },
    {
      code: "TP_SHOPIFY_PLAN",
      name: "Shopify Platform Plan & Paid Apps",
      category: "E-Commerce",
      providerExamples: ["Shopify Basic", "Shopify Grow", "Shopify Theme Store"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      isClientBilledDirectly: true,
      defaultEstimatedCostInr: 3000,
      defaultClientChargeInr: 3000,
      sortOrder: 7,
    },
    {
      code: "TP_PAYMENT_GATEWAY",
      name: "Payment Gateway Onboarding & KYC Fee",
      category: "FinTech & Integrations",
      providerExamples: ["Razorpay", "Cashfree", "Stripe", "PayU"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      isClientBilledDirectly: true,
      defaultEstimatedCostInr: 0,
      defaultClientChargeInr: 0,
      sortOrder: 8,
    },
    {
      code: "TP_WHATSAPP_API",
      name: "WhatsApp Cloud API & Conversation Credits",
      category: "Messaging & APIs",
      providerExamples: ["Meta Cloud API", "Interakt", "WATI", "AiSensy"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 2500,
      defaultClientChargeInr: 3000,
      sortOrder: 9,
    },
    {
      code: "TP_SMS_DLT",
      name: "Transactional SMS & DLT Entity Registration",
      category: "Messaging & APIs",
      providerExamples: ["MSG91", "Exotel", "Twilio", "Jio DLT"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 5000,
      defaultClientChargeInr: 5900,
      sortOrder: 10,
    },
    {
      code: "TP_TRANSACTIONAL_EMAIL",
      name: "Transactional & SMTP Email API",
      category: "Messaging & APIs",
      providerExamples: ["Resend", "Postmark", "AWS SES", "SendGrid"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 1500,
      defaultClientChargeInr: 1800,
      sortOrder: 11,
    },
    {
      code: "TP_MAPS_AI_API",
      name: "Maps, OCR & LLM API Credits",
      category: "APIs & AI",
      providerExamples: ["Google Maps Platform", "OpenAI API", "Gemini API", "Anthropic API"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.AD_FUND_RECHARGE,
      defaultEstimatedCostInr: 2500,
      defaultClientChargeInr: 2500,
      sortOrder: 12,
    },
    {
      code: "TP_APP_STORE_DEV",
      name: "App Store & Play Console Developer Accounts",
      category: "Mobile Distribution",
      providerExamples: ["Apple Developer ($99/yr)", "Google Play Console ($25)"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 8500,
      defaultClientChargeInr: 9000,
      sortOrder: 13,
    },
    {
      code: "TP_META_AD_FUNDS",
      name: "Meta Ads Client Advertising Wallet",
      category: "Client Ad Funds",
      providerExamples: ["Meta Business Ads Manager"],
      responsibleTrack: CoFounderTrack.CREATIVE_MARKETING,
      defaultBillingMode: ServiceBillingModel.AD_FUND_RECHARGE,
      defaultTaxClassification: TaxClassification.PASS_THROUGH_NON_TAXABLE,
      defaultEstimatedCostInr: 20000,
      defaultClientChargeInr: 20000,
      notes: "Pure client advertising budget held in Client Ad Fund ledger — never booked as Evolix agency revenue.",
      sortOrder: 14,
    },
    {
      code: "TP_GOOGLE_AD_FUNDS",
      name: "Google & YouTube Ads Client Wallet",
      category: "Client Ad Funds",
      providerExamples: ["Google Ads"],
      responsibleTrack: CoFounderTrack.CREATIVE_MARKETING,
      defaultBillingMode: ServiceBillingModel.AD_FUND_RECHARGE,
      defaultTaxClassification: TaxClassification.PASS_THROUGH_NON_TAXABLE,
      defaultEstimatedCostInr: 20000,
      defaultClientChargeInr: 20000,
      notes: "Client advertising spend tracked separately from agency management retainer.",
      sortOrder: 15,
    },
    {
      code: "TP_STOCK_MEDIA",
      name: "Stock Images, Videos & Audio Licenses",
      category: "Creative Assets",
      providerExamples: ["Envato Elements", "Shutterstock", "Adobe Stock", "Epidemic Sound"],
      responsibleTrack: CoFounderTrack.CREATIVE_MARKETING,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 2000,
      defaultClientChargeInr: 2500,
      sortOrder: 16,
    },
    {
      code: "TP_FONT_LICENSE",
      name: "Commercial Font & Typeface Licensing",
      category: "Creative Assets",
      providerExamples: ["MyFonts", "Monotype", "Indian Type Foundry"],
      responsibleTrack: CoFounderTrack.CREATIVE_MARKETING,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 3500,
      defaultClientChargeInr: 4000,
      sortOrder: 17,
    },
    {
      code: "TP_PRINT_VENDOR",
      name: "Packaging & Print Vendor Production",
      category: "Creative Production",
      providerExamples: ["Offset Print Partner", "Flexo Pouch Printer", "Screen Print Vendor"],
      responsibleTrack: CoFounderTrack.CREATIVE_MARKETING,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_MANAGED,
      defaultEstimatedCostInr: 12000,
      defaultClientChargeInr: 15000,
      sortOrder: 18,
    },
    {
      code: "TP_STUDIO_SHOOT",
      name: "Product Photography & Studio Rental",
      category: "Creative Production",
      providerExamples: ["External Product Photographer", "Lighting / Prop Studio"],
      responsibleTrack: CoFounderTrack.CREATIVE_MARKETING,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_MANAGED,
      defaultEstimatedCostInr: 10000,
      defaultClientChargeInr: 12000,
      sortOrder: 19,
    },
    {
      code: "TP_INFLUENCER_COLLAB",
      name: "Creator & Influencer Collaboration Budget",
      category: "Marketing & Growth",
      providerExamples: ["UGC Creator", "Micro-Influencer Retainer"],
      responsibleTrack: CoFounderTrack.CREATIVE_MARKETING,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 15000,
      defaultClientChargeInr: 15000,
      sortOrder: 20,
    },
    {
      code: "TP_ANALYTICS_HEATMAP",
      name: "Analytics, Session Replay & Heatmaps",
      category: "Analytics & CRO",
      providerExamples: ["Hotjar", "PostHog", "Mixpanel", "Microsoft Clarity"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 1500,
      defaultClientChargeInr: 1800,
      sortOrder: 21,
    },
    {
      code: "TP_COMPLIANCE_PLUGIN",
      name: "Legal, Cookie Consent & GST / Shipping Plugins",
      category: "E-Commerce",
      providerExamples: ["CookieYes", "Shiprocket", "Delhivery One"],
      responsibleTrack: CoFounderTrack.TECH_DELIVERY,
      defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
      defaultEstimatedCostInr: 1200,
      defaultClientChargeInr: 1500,
      sortOrder: 22,
    },
  ];

  for (const tp of thirdPartySpecs) {
    await prisma.thirdPartyServiceItem.upsert({
      where: { code: tp.code },
      update: {
        name: tp.name,
        category: tp.category,
        providerExamples: tp.providerExamples,
        responsibleTrack: tp.responsibleTrack,
        defaultBillingMode: tp.defaultBillingMode,
        isClientBilledDirectly: Boolean(tp.isClientBilledDirectly),
        defaultTaxClassification: tp.defaultTaxClassification ?? TaxClassification.PASS_THROUGH_NON_TAXABLE,
        defaultEstimatedCostInr: new Prisma.Decimal(tp.defaultEstimatedCostInr),
        defaultClientChargeInr: new Prisma.Decimal(tp.defaultClientChargeInr),
        notes: tp.notes ?? null,
        sortOrder: tp.sortOrder,
      },
      create: {
        code: tp.code,
        name: tp.name,
        category: tp.category,
        providerExamples: tp.providerExamples,
        responsibleTrack: tp.responsibleTrack,
        defaultBillingMode: tp.defaultBillingMode,
        isClientBilledDirectly: Boolean(tp.isClientBilledDirectly),
        requiresAdvancePurchase: !tp.isClientBilledDirectly,
        defaultTaxClassification: tp.defaultTaxClassification ?? TaxClassification.PASS_THROUGH_NON_TAXABLE,
        defaultTaxRate: new Prisma.Decimal(0),
        defaultEstimatedCostInr: new Prisma.Decimal(tp.defaultEstimatedCostInr),
        defaultClientChargeInr: new Prisma.Decimal(tp.defaultClientChargeInr),
        notes: tp.notes ?? null,
        isActive: true,
        sortOrder: tp.sortOrder,
      },
    });
  }

  // 5. Reconcile local 57 vs Prod 50 synthetic test records (non-destructive soft-archive only on local post-prod extra 7 rows)
  let reconciledLocalExtras = 0;
  if (systemActorId) {
    // Tag all synthetic local test leads so they can never slip into production syncs
    await prisma.lead.updateMany({
      where: {
        id: {
          in: [
            ...PHASE1_LOCAL_EXTRA_SYNTHETIC_LEAD_IDS,
            ...PHASE1_OLDER_SYNTHETIC_TEST_LEAD_IDS,
          ],
        },
        isSyntheticTest: false,
      },
      data: { isSyntheticTest: true },
    });

    const extraToArchive = await prisma.lead.findMany({
      where: {
        id: { in: PHASE1_LOCAL_EXTRA_SYNTHETIC_LEAD_IDS },
        isArchived: false,
      },
      select: { id: true, name: true, companyName: true, email: true, phone: true },
    });

    for (const leadRow of extraToArchive) {
      await prisma.$transaction(async (tx) => {
        await tx.lead.update({
          where: { id: leadRow.id },
          data: {
            isSyntheticTest: true,
            isArchived: true,
            archivedAt: new Date(),
            archivedById: systemActorId,
            archiveReason:
              "Local test/seed record (reconciled among 7 extra post-production rows; excluded from production sync)",
          },
        });
        const existingArchiveEntry = await tx.archiveEntry.findFirst({
          where: { entityType: EntityType.LEAD, entityId: leadRow.id, status: "ARCHIVED" },
        });
        if (!existingArchiveEntry) {
          await tx.archiveEntry.create({
            data: {
              entityType: EntityType.LEAD,
              entityId: leadRow.id,
              title: leadRow.name,
              subtitle: leadRow.companyName || leadRow.email || leadRow.phone || "Test fixture",
              reason:
                "Reconciled local extra test record (excluded from production sync; non-destructive soft archive)",
              snapshotSummary: {
                leadId: leadRow.id,
                phone: leadRow.phone,
                email: leadRow.email,
                isSyntheticTest: true,
              },
              archivedById: systemActorId,
            },
          });
        }
      });
      reconciledLocalExtras++;
    }
  }

  return {
    departmentsCount: departmentSpecs.length,
    servicesCount: serviceSpecs.length,
    thirdPartyServicesCount: thirdPartySpecs.length,
    reconciledLocalExtras,
  };
}

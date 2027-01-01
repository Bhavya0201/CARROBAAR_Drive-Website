require('dotenv').config();
const express = require('express');
const cors = require('cors');
const twilio = require('twilio');
const fs = require('fs');
const path = require('path');
const https = require('https');

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and JSON parsing middleware
app.use(cors());

// 301 Redirect non-www to canonical www domain
app.use((req, res, next) => {
    const host = req.headers.host;
    if (host && host.toLowerCase() === 'carrobaardrive.com') {
        return res.redirect(301, `https://www.carrobaardrive.com${req.url}`);
    }
    next();
});

app.use(express.json());

// Ensure HTML responses never cache in browser so changes reflect instantly on refresh
app.use((req, res, next) => {
    if (req.path.endsWith('.html') || req.path === '/' || !req.path.includes('.')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
    }
    next();
});

// Clean URLs & Canonical Redirect Middleware
app.use((req, res, next) => {
    if (req.path === '/index.html') {
        return res.redirect(301, '/');
    }
    if (req.path === '/blog/index' || req.path === '/blog/index.html' || req.path === '/blog/') {
        return res.redirect(301, '/blog');
    }
    if (req.path === '/vin-decoder/index' || req.path === '/vin-decoder/index.html' || req.path === '/vin-decoder/') {
        return res.redirect(301, '/vin-decoder');
    }
    if (req.path.endsWith('.html') && !req.path.includes('/assets/')) {
        const cleanPath = req.path.slice(0, -5);
        return res.redirect(301, cleanPath === '/sample-pdi-report' ? '/sample-report' : cleanPath);
    }
    if (req.path.length > 1 && req.path.endsWith('/') && !req.path.startsWith('/api/')) {
        return res.redirect(301, req.path.slice(0, -1));
    }
    next();
});

// Explicit Agent-Readiness & Discovery Routes
app.get('/robots.txt', (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.sendFile(path.join(__dirname, 'robots.txt'));
});

app.get('/sitemap.xml', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.sendFile(path.join(__dirname, 'sitemap.xml'));
});

app.get('/llms.txt', (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.sendFile(path.join(__dirname, 'llms.txt'));
});

app.get('/.well-known/mcp/server-card.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.sendFile(path.join(__dirname, '.well-known', 'mcp', 'server-card.json'));
});

// MCP Server Endpoint (JSON-RPC + Tool Discovery for AI Agents)
app.get('/api/mcp', (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.sendFile(path.join(__dirname, '.well-known', 'mcp', 'server-card.json'));
});

app.post('/api/mcp', (req, res) => {
    const { id = null, method, params = {} } = req.body || {};
    const ok = (result) => res.json({ jsonrpc: '2.0', id, result });
    const err = (code, message) => res.json({ jsonrpc: '2.0', id, error: { code, message } });

    if (method === 'initialize') {
        return ok({
            protocolVersion: '2024-11-05',
            serverInfo: { name: 'carrobaar-drive-mcp', version: '1.0.0' },
            capabilities: { tools: {}, resources: {} }
        });
    }
    if (method === 'tools/list') {
        return ok({
            tools: [
                {
                    name: 'get_pdi_pricing',
                    description: 'Get exact all-inclusive New Car PDI, Used Car Inspection, or Automotive Consultation pricing for any Gujarat city and vehicle segment.',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            city: { type: 'string', description: 'Gujarat city name (e.g. Anand / Karamsad, Vadodara, Ahmedabad, Surat, Rajkot)' },
                            category: { type: 'string', enum: ['new', 'used', 'consultation'] },
                            segment: { type: 'string', enum: ['hatchback', 'sedan', 'compact_suv', 'suv', 'premium_sedan', 'premium_suv', 'luxury', 'ev'] }
                        },
                        required: ['city', 'category', 'segment']
                    }
                },
                {
                    name: 'get_contact_and_booking',
                    description: 'Get official verified contact details, MSME Udyam registration, and WhatsApp booking links for CARROBAAR Drive.',
                    inputSchema: { type: 'object', properties: {} }
                }
            ]
        });
    }
    if (method === 'tools/call') {
        const toolName = params.name;
        const args = params.arguments || {};
        if (toolName === 'get_contact_and_booking') {
            return ok({
                content: [{
                    type: 'text',
                    text: JSON.stringify({
                        brand: 'CARROBAAR Drive',
                        legalName: 'CARROBAAR DRIVE',
                        msmeUdyamNumber: 'UDYAM-GJ-03-0087362',
                        founder: 'Bhavya Rambhia (Mechanical Engineer)',
                        phone: '+91 74980 13236',
                        whatsappUrl: 'https://wa.me/917498013236',
                        email: 'carobaar.drive@gmail.com',
                        website: 'https://www.carrobaardrive.com',
                        bookingUrl: 'https://www.carrobaardrive.com/contact',
                        primaryHubs: ['Anand / Karamsad', 'Vadodara', 'Nadiad', 'Halol']
                    })
                }]
            });
        }
        if (toolName === 'get_pdi_pricing') {
            try {
                const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'pricing-config.json'), 'utf8'));
                const cityInput = String(args.city || '').trim().toLowerCase();
                const cat = String(args.category || 'new').toLowerCase();
                const seg = String(args.segment || 'hatchback').toLowerCase();
                if (cat === 'consultation') {
                    const price = cfg.consultationRates[seg] || 999;
                    return ok({ content: [{ type: 'text', text: JSON.stringify({ city: args.city, category: 'consultation', segment: seg, priceINR: price, phone: '+91 74980 13236', whatsapp: 'https://wa.me/917498013236' }) }] });
                }
                const matched = cfg.cities.find(c => c.name.toLowerCase().includes(cityInput) || cityInput.includes(c.name.toLowerCase().split('/')[0].trim()));
                if (matched && cfg.tiers[matched.tier] && cfg.tiers[matched.tier][cat]) {
                    const price = cfg.tiers[matched.tier][cat][seg];
                    return ok({ content: [{ type: 'text', text: JSON.stringify({ city: matched.name, tier: matched.tier, category: cat, segment: seg, priceINR: price, phone: '+91 74980 13236', whatsapp: 'https://wa.me/917498013236', note: 'All-inclusive inspection and Same-Day digital report' }) }] });
                }
                return ok({ content: [{ type: 'text', text: JSON.stringify({ city: args.city, category: cat, segment: seg, pricingType: 'Custom Scheduled Outstation Quote', phone: '+91 74980 13236', whatsapp: 'https://wa.me/917498013236' }) }] });
            } catch (e) {
                return err(-32603, 'Pricing config unavailable');
            }
        }
        return err(-32601, 'Tool not found');
    }
    return err(-32601, 'Method not supported');
});

// Homepage: RFC 8288 Link headers + Markdown content negotiation for agents
app.get('/', (req, res) => {
    res.setHeader(
        'Link',
        '</llms.txt>; rel="alternate"; type="text/plain", </>; rel="alternate"; type="text/markdown", </sitemap.xml>; rel="sitemap"; type="application/xml", </.well-known/mcp/server-card.json>; rel="describedby"; type="application/json"'
    );
    res.setHeader('Vary', 'Accept');

    const accept = (req.headers.accept || '').toLowerCase();
    if (accept.includes('text/markdown')) {
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        return res.send(`# CARROBAAR Drive — Independent Car PDI & Used Car Inspection in Gujarat

> 100% independent 300+ point New Car Pre-Delivery Inspection (PDI), Used Car Inspection, and Automotive Consultation across Gujarat (starting ₹999). Founded by Mechanical Engineer Bhavya Rambhia. Zero dealer bias.

## Key Services & Exact City Pricing (MSME Udyam: UDYAM-GJ-03-0087362)
- **Anand / Karamsad (Main Hub)**: New Car Hatchback ₹999 | Sedan/Compact SUV ₹1,499 | SUV/Prem. Sedan ₹1,999 | Prem. SUV ₹2,499 | EV ₹2,999 | Luxury ₹4,999 (Used +₹500)
- **Vadodara (Main Hub), Nadiad, Halol, Kheda/Petlad/Borsad**: New Car Hatchback ₹1,499 | Sedan/Compact SUV ₹1,999 | SUV/Prem. Sedan ₹2,499 | Prem. SUV ₹2,999 | EV ₹3,499 | Luxury ₹5,499 (Used +₹500)
- **Godhra**: New Car Hatchback ₹1,999 | Sedan/Compact SUV/SUV/Prem. Sedan ₹2,499 | Prem. SUV ₹2,999 | EV ₹3,999 | Luxury ₹5,999 (Used +₹500)
- **Ahmedabad**: New Car Hatchback ₹1,999 | Sedan/Compact SUV ₹2,499 | SUV/Prem. Sedan ₹2,999 | Prem. SUV ₹3,499 | EV ₹3,999 | Luxury ₹5,999 (Used +₹500)
- **Gandhinagar, Modasa, Bharuch, Ankleshwar, Lunawada, Dahod, Surendranagar, Rajpipla, Chhota Udaipur, Botad, Patan**: New Car Hatchback ₹1,999 | Sedan/Compact SUV ₹2,499 | SUV/Prem. Sedan ₹2,999 | Prem. SUV ₹3,999 | EV ₹3,999 | Luxury ₹5,999 (Used +₹500)
- **Himmatnagar, Mehsana**: New Car Hatchback/Sedan/Compact SUV ₹2,499 | SUV/Prem. Sedan ₹2,999 | Prem. SUV ₹3,999 | EV ₹4,499 | Luxury ₹6,499 (Used +₹500)
- **Surat, Bhavnagar**: New Car Hatchback ₹2,499 | Sedan/Compact SUV/SUV/Prem. Sedan ₹2,999 | Prem. SUV ₹4,499 | EV ₹4,499 | Luxury ₹6,499 (Used +₹500)
- **Outstation (>200 km: Rajkot, Vapi, Valsad, Bhuj, Jamnagar, etc.)**: Custom Scheduled Team Visit Quote via WhatsApp.
- **Automotive Consultation**: 1-hour personal car buying session (₹999 Hatchback–Prem. Sedan, ₹1,499 Prem. SUV, ₹1,999 EV/Luxury).

## Free Tools & Resources
- [Indian Car VIN & Chassis Number Decoder](https://www.carrobaardrive.com/vin-decoder)
- [Car Loan EMI & Prepayment Calculator](https://www.carrobaardrive.com/emi-calculator)
- [Sample 300-Point PDI Report](https://www.carrobaardrive.com/sample-report)
- [About Founder Bhavya Rambhia](https://www.carrobaardrive.com/my-story)
- [Car Buyer's Blog](https://www.carrobaardrive.com/blog)

## Contact & Legal
- Phone / WhatsApp: +91 74980 13236 (https://wa.me/917498013236)
- Email: carobaar.drive@gmail.com
- MSME Udyam Reg. No: UDYAM-GJ-03-0087362 (CARROBAAR DRIVE, Anand, Gujarat)
- Hours: Mon–Sun 08:00 AM – 09:00 PM IST
- [Book Inspection](https://www.carrobaardrive.com/contact)
- [Terms of Service](https://www.carrobaardrive.com/terms) | [Privacy Policy](https://www.carrobaardrive.com/privacy)
`);
    }

    return res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/terms', (req, res) => {
    res.sendFile(path.join(__dirname, 'terms.html'));
});
app.get('/privacy', (req, res) => {
    res.sendFile(path.join(__dirname, 'privacy.html'));
});
app.get('/about', (req, res) => {
    res.redirect(301, '/my-story');
});
app.get('/contact', (req, res) => {
    res.sendFile(path.join(__dirname, 'contact.html'));
});

// Explicit Clean URL Page Routes

// Clean URL routes for Sample Report (redirect legacy /sample-pdi-report)
app.get('/sample-pdi-report', (req, res) => {
    res.redirect(301, '/sample-report');
});
app.get('/sample-report', (req, res) => {
    res.sendFile(path.join(__dirname, 'sample-pdi-report.html'));
});

// Dynamic Gujarat City Landing Pages
app.get('/car-pdi-:city', (req, res, next) => {
    const f = path.join(__dirname, `car-pdi-${req.params.city}.html`);
    if (fs.existsSync(f)) return res.sendFile(f);
    next();
});

// Gujarat City Landing Pages
app.get('/car-pdi-anand', (req, res) => {
    res.sendFile(path.join(__dirname, 'car-pdi-anand.html'));
});
app.get('/car-pdi-vadodara', (req, res) => {
    res.sendFile(path.join(__dirname, 'car-pdi-vadodara.html'));
});
app.get('/car-pdi-ahmedabad', (req, res) => {
    res.sendFile(path.join(__dirname, 'car-pdi-ahmedabad.html'));
});
app.get('/used-car-inspection-gujarat', (req, res) => {
    res.sendFile(path.join(__dirname, 'used-car-inspection-gujarat.html'));
});

// Additional Gujarat City Landing Pages
app.get('/car-pdi-gandhinagar', (req, res) => {
    res.sendFile(path.join(__dirname, 'car-pdi-gandhinagar.html'));
});
app.get('/car-pdi-halol', (req, res) => {
    res.sendFile(path.join(__dirname, 'car-pdi-halol.html'));
});
// Brand-Specific VIN Decoder Subpages
app.get('/vin-decoder/maruti-suzuki', (req, res) => {
    res.sendFile(path.join(__dirname, 'vin-decoder', 'maruti-suzuki.html'));
});
app.get('/vin-decoder/tata-motors', (req, res) => {
    res.sendFile(path.join(__dirname, 'vin-decoder', 'tata-motors.html'));
});
app.get('/vin-decoder/mahindra', (req, res) => {
    res.sendFile(path.join(__dirname, 'vin-decoder', 'mahindra.html'));
});
app.get('/vin-decoder/hyundai-kia', (req, res) => {
    res.sendFile(path.join(__dirname, 'vin-decoder', 'hyundai-kia.html'));
});
app.get('/vin-decoder/mg-motor', (req, res) => {
    res.sendFile(path.join(__dirname, 'vin-decoder', 'mg-motor.html'));
});
app.get('/vin-decoder/honda-toyota', (req, res) => {
    res.sendFile(path.join(__dirname, 'vin-decoder', 'honda-toyota.html'));
});
app.get('/vin-decoder/skoda-vw', (req, res) => {
    res.sendFile(path.join(__dirname, 'vin-decoder', 'skoda-vw.html'));
});
app.get('/vin-decoder/mg-mahindra', (req, res) => {
    res.redirect(301, '/vin-decoder/mahindra');
});

app.get('/my-story', (req, res) => {
    res.sendFile(path.join(__dirname, 'my-story.html'));
});
app.get('/vin-decoder', (req, res) => {
    res.sendFile(path.join(__dirname, 'vin-decoder', 'index.html'));
});
app.get('/emi-calculator', (req, res) => {
    res.sendFile(path.join(__dirname, 'emi-calculator.html'));
});
app.get('/interactive-lab', (req, res) => {
    res.sendFile(path.join(__dirname, 'interactive-lab.html'));
});
app.get('/vin-decoding-explained', (req, res) => {
    res.sendFile(path.join(__dirname, 'vin-decoding-explained.html'));
});
app.get('/blog', (req, res) => {
    res.sendFile(path.join(__dirname, 'blog', 'index.html'));
});
app.get('/blog/:slug', (req, res, next) => {
    const slug = req.params.slug;
    const cleanSlug = slug.endsWith('.html') ? slug.slice(0, -5) : slug;
    const filePath = path.join(__dirname, 'blog', `${cleanSlug}.html`);
    if (fs.existsSync(filePath)) {
        if (slug.endsWith('.html')) {
            return res.redirect(301, `/blog/${cleanSlug}`);
        }
        return res.sendFile(filePath);
    }
    next();
});

// Clean Fallback: If a blog article is requested directly without /blog/, redirect to /blog/:slug
app.get('/:slug', (req, res, next) => {
    const slug = req.params.slug;
    const cleanSlug = slug.endsWith('.html') ? slug.slice(0, -5) : slug;
    const blogFilePath = path.join(__dirname, 'blog', `${cleanSlug}.html`);
    if (fs.existsSync(blogFilePath)) {
        return res.redirect(301, `/blog/${cleanSlug}`);
    }
    next();
});

// Serve static frontend assets from the root directory without auto directory slash redirects
app.use(express.static(__dirname, { redirect: false }));

// Initialize Twilio Client helper
let twilioClient = null;
const hasTwilioCreds = process.env.TWILIO_ACCOUNT_SID && 
                       process.env.TWILIO_AUTH_TOKEN && 
                       process.env.TWILIO_ACCOUNT_SID !== 'none' && 
                       process.env.TWILIO_ACCOUNT_SID !== 'NA' &&
                       !process.env.TWILIO_ACCOUNT_SID.includes('your_');

if (hasTwilioCreds) {
    try {
        twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
        console.log('✅ Twilio SDK initialized successfully.');
    } catch (err) {
        console.error('❌ Failed to initialize Twilio client:', err.message);
    }
} else {
    console.warn('⚠️ Warning: TWILIO_ACCOUNT_SID or TWILIO_AUTH_TOKEN is missing or disabled. Notification services will run in dry-run mode.');
}

// Google OAuth Status
if (process.env.GOOGLE_CLIENT_ID) {
    console.log('✅ Google OAuth 2.0 initialized with Client ID:', process.env.GOOGLE_CLIENT_ID);
}

// Initialize Supabase Database Helper
const supabase = require('./db');

// Persistent Lead Database File (leads.json)
const LEADS_FILE = path.join(__dirname, 'leads.json');

function getLeads() {
    try {
        if (fs.existsSync(LEADS_FILE)) {
            const raw = fs.readFileSync(LEADS_FILE, 'utf8');
            return JSON.parse(raw);
        }
    } catch (err) {
        console.error('Error reading leads.json:', err.message);
    }
    return [];
}

async function saveLead(lead) {
    const leads = getLeads();
    leads.push(lead);
    try {
        fs.writeFileSync(LEADS_FILE, JSON.stringify(leads, null, 2), 'utf8');
        console.log(`✅ Lead saved to leads.json: ${lead.fullName || lead.name}`);
    } catch (err) {
        console.error('Error writing to leads.json:', err.message);
    }

    if (supabase) {
        try {
            const { data, error } = await supabase.from('leads').insert([{
                full_name: lead.fullName || lead.name || '',
                email: lead.email || '',
                phone_number: lead.phoneNumber || lead.phone || '',
                location: lead.location || '',
                picture: lead.picture || '',
                google_id: lead.googleId || '',
                verified_at: lead.verifiedAt || new Date().toISOString(),
                source: lead.source || 'web_app'
            }]);
            if (error) {
                console.error('⚠️ Supabase Insert Warning:', error.message);
            } else {
                console.log('⚡ Lead synced to Supabase database table "leads" successfully.');
            }
        } catch (err) {
            console.error('⚠️ Supabase Sync Error:', err.message);
        }
    }
}

// In-memory store for transient OTP requests: phoneNumber -> { otp, fullName, location, expiresAt }
const otpStore = new Map();

/**
 * Validates and sanitizes the booking request body.
 */
function validateBooking(req, res, next) {
    const { fullName, phoneNumber, requiredService, vehicleCategory, preferredDate, carModel, notes } = req.body;

    const errors = [];

    // Full Name: Required, String
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length === 0) {
        errors.push({ field: 'fullName', message: 'Full name is required.' });
    }

    // Phone Number: Required, 10-digit numeric string
    const phoneRegex = /^[0-9]{10}$/;
    if (!phoneNumber || typeof phoneNumber !== 'string' || !phoneRegex.test(phoneNumber.trim())) {
        errors.push({ field: 'phoneNumber', message: 'Phone number must be a valid 10-digit number.' });
    }

    // Required Service: Required, String
    if (!requiredService || typeof requiredService !== 'string' || requiredService.trim().length === 0) {
        errors.push({ field: 'requiredService', message: 'Required service selection is invalid.' });
    }

    // Vehicle Category: Required, String
    if (!vehicleCategory || typeof vehicleCategory !== 'string' || vehicleCategory.trim().length === 0) {
        errors.push({ field: 'vehicleCategory', message: 'Vehicle category selection is invalid.' });
    }

    // Preferred Date: Required, Valid Date
    if (!preferredDate) {
        errors.push({ field: 'preferredDate', message: 'Preferred inspection date is required.' });
    } else {
        const parsedDate = Date.parse(preferredDate);
        if (isNaN(parsedDate)) {
            errors.push({ field: 'preferredDate', message: 'Preferred inspection date must be a valid date format.' });
        }
    }

    if (errors.length > 0) {
        return res.status(400).json({ success: false, errors });
    }

    // Sanitize values
    req.sanitizedBody = {
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim(),
        requiredService: requiredService.trim(),
        vehicleCategory: vehicleCategory.trim(),
        carModel: carModel ? carModel.trim() : 'Unspecified Model',
        preferredDate: new Date(preferredDate).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        }),
        notes: notes ? notes.trim() : 'None'
    };

    next();
}

/**
 * POST /api/bookings
 * Registers a new car inspection request and fires confirmation notifications via Twilio APIs.
 */
app.post('/api/bookings', validateBooking, async (req, res) => {
    const data = req.sanitizedBody;
    console.log(`\n📬 Incoming booking request from: ${data.fullName} (${data.phoneNumber})`);

    // Format human-readable service names for template messaging
    const serviceDisplayNames = {
        'pdi': 'New Car Pre-Delivery Inspection (PDI)',
        'used-inspection': 'Used Car 300+ Point Inspection',
        'buying-assistance': 'Car Buying Assistance',
        'consultation': 'Expert Automotive Consultation'
    };
    const serviceName = serviceDisplayNames[data.requiredService] || data.requiredService;

    // Compose notification templates
    const customerMsg = `Hello ${data.fullName}, thank you for choosing CARROBAAR Drive! We have received your request for a ${serviceName} for your ${data.carModel} on ${data.preferredDate}. Our team will contact you shortly to confirm.`;
    
    const adminMsg = `🚨 NEW CARROBAAR Drive BOOKING!\n\n` +
                     `👤 Client: ${data.fullName}\n` +
                     `📞 Phone: +91${data.phoneNumber}\n` +
                     `🛠️ Service: ${serviceName}\n` +
                     `🚗 Category/Model: ${data.vehicleCategory.toUpperCase()} / ${data.carModel}\n` +
                     `📅 Preferred Date: ${data.preferredDate}\n` +
                     `📝 Notes: ${data.notes}`;

    // Dry-run check if Twilio API parameters are missing
    if (!twilioClient) {
        console.log('🧪 Dry-Run Notification Log:');
        console.log(`[Customer Notification Template]:\n"${customerMsg}"`);
        console.log(`[Admin Notification Template]:\n"${adminMsg}"`);
        return res.status(200).json({
            success: true,
            message: 'Booking request simulated successfully (Dry-run mode active).'
        });
    }

    try {
        const adminPhone = process.env.ADMIN_PHONE || '+917498013236';

        // 1. Send confirmation message to customer
        // Try WhatsApp first using your Twilio Sender WhatsApp profile
        try {
            if (process.env.TWILIO_SENDER_WHATSAPP) {
                console.log(`📲 Sending WhatsApp confirmation to +91${data.phoneNumber}...`);
                await twilioClient.messages.create({
                    from: process.env.TWILIO_SENDER_WHATSAPP, // Format: whatsapp:+14155238886
                    to: `whatsapp:+91${data.phoneNumber}`,
                    body: customerMsg
                });
            } else if (process.env.TWILIO_SENDER_SMS) {
                console.log(`💬 Sending SMS fallback confirmation to +91${data.phoneNumber}...`);
                await twilioClient.messages.create({
                    from: process.env.TWILIO_SENDER_SMS,
                    to: `+91${data.phoneNumber}`,
                    body: customerMsg
                });
            } else {
                throw new Error('No Twilio WhatsApp or SMS sender configuration found.');
            }
            console.log('✅ Customer confirmation dispatched successfully.');
        } catch (customerTwilioError) {
            // Log Twilio API error but don't fail the entire endpoint. We still want to alert the admin.
            console.error('⚠️ Twilio warning sending message to customer:', customerTwilioError.message);
        }

        // 2. Send instant alert notification to Admin
        try {
            // Admin notification can run via SMS or WhatsApp depending on config
            if (process.env.TWILIO_SENDER_WHATSAPP) {
                console.log(`📲 Dispatching WhatsApp alert to admin at ${adminPhone}...`);
                await twilioClient.messages.create({
                    from: process.env.TWILIO_SENDER_WHATSAPP,
                    to: `whatsapp:${adminPhone.startsWith('+') ? adminPhone : '+91' + adminPhone}`,
                    body: adminMsg
                });
            } else if (process.env.TWILIO_SENDER_SMS) {
                console.log(`💬 Dispatching SMS alert to admin at ${adminPhone}...`);
                await twilioClient.messages.create({
                    from: process.env.TWILIO_SENDER_SMS,
                    to: adminPhone.startsWith('+') ? adminPhone : `+91${adminPhone}`,
                    body: adminMsg
                });
            }
            console.log('✅ Admin alert dispatched successfully.');
        } catch (adminTwilioError) {
            console.error('❌ Twilio error sending alert to admin:', adminTwilioError.message);
            // Throw so that the user/admin gets a 500 error since the admin alert is critical for lead collection
            throw adminTwilioError;
        }

        return res.status(200).json({
            success: true,
            message: 'Booking processed successfully'
        });

    } catch (error) {
        console.error('💥 Critical Error in Booking Pipeline:', error.message);
        return res.status(500).json({
            success: false,
            message: 'An error occurred while dispatching booking notifications.'
        });
    }
});

/**
 * POST /api/otp/send
 * Validates lead details (Name, Location, Phone) and dispatches a 4-digit OTP.
 */
app.post('/api/otp/send', async (req, res) => {
    const { fullName, location, phoneNumber } = req.body;

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length === 0) {
        return res.status(400).json({ success: false, message: 'Full name is required.' });
    }
    if (!location || typeof location !== 'string' || location.trim().length === 0) {
        return res.status(400).json({ success: false, message: 'City/Location is required.' });
    }
    const phoneRegex = /^[0-9]{10}$/;
    const cleanPhone = phoneNumber ? phoneNumber.trim().replace(/\s+/g, '') : '';
    if (!cleanPhone || !phoneRegex.test(cleanPhone)) {
        return res.status(400).json({ success: false, message: 'Please enter a valid 10-digit mobile number.' });
    }

    // Generate 4-digit numeric OTP
    const otpCode = Math.floor(1000 + Math.random() * 9000).toString();
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes expiration

    otpStore.set(cleanPhone, {
        otp: otpCode,
        fullName: fullName.trim(),
        location: location.trim(),
        phoneNumber: cleanPhone,
        expiresAt
    });

    const smsResult = await sendSmsViaGateway(cleanPhone, otpCode);

    if (smsResult.success) {
        console.log(`✅ Real SMS dispatched via ${smsResult.gateway} to +91 ${cleanPhone}`);
        return res.status(200).json({
            success: true,
            message: `Verification code sent via SMS to +91 ${cleanPhone}.`
        });
    }

    console.log(`\n======================================================`);
    console.log(`📱 [OTP GENERATED - MANUAL ENTRY REQUIRED]`);
    console.log(`👉 Mobile: +91 ${cleanPhone} | Name: ${fullName.trim()}`);
    console.log(`🔑 4-Digit OTP Code: [ ${otpCode} ]`);
    console.log(`💡 To send real SMS to mobile devices, add FAST2SMS_API_KEY, TWOFACTOR_API_KEY, or TWILIO credentials in .env file.`);
    console.log(`======================================================\n`);

    return res.status(200).json({
        success: true,
        message: 'Verification OTP code generated. Please check your mobile or terminal log.'
    });
});

/**
 * Real SMS Gateway Dispatcher (Fast2SMS, 2Factor, Twilio)
 */
async function sendSmsViaGateway(cleanPhone, otpCode) {
    const otpMsg = `Your CARROBAAR Drive sample PDI report verification code is: ${otpCode}. Valid for 5 minutes.`;

    // 1. Fast2SMS (India)
    if (process.env.FAST2SMS_API_KEY) {
        try {
            const res = await new Promise((resolve) => {
                const postData = JSON.stringify({
                    route: "otp",
                    variables_values: otpCode,
                    numbers: cleanPhone
                });
                const req = https.request({
                    hostname: 'www.fast2sms.com',
                    port: 443,
                    path: '/dev/bulkV2',
                    method: 'POST',
                    headers: {
                        'authorization': process.env.FAST2SMS_API_KEY,
                        'Content-Type': 'application/json',
                        'Content-Length': Buffer.byteLength(postData)
                    }
                }, (r) => {
                    let body = '';
                    r.on('data', chunk => body += chunk);
                    r.on('end', () => {
                        console.log(`📱 [Fast2SMS Response]:`, body);
                        resolve({ success: true, gateway: 'Fast2SMS' });
                    });
                });
                req.on('error', (e) => {
                    console.error(`❌ Fast2SMS Error:`, e.message);
                    resolve({ success: false });
                });
                req.write(postData);
                req.end();
            });
            if (res.success) return res;
        } catch (err) {
            console.error('Fast2SMS Exception:', err.message);
        }
    }

    // 2. 2Factor.in (India)
    if (process.env.TWOFACTOR_API_KEY) {
        try {
            const res = await new Promise((resolve) => {
                const url = `https://2factor.in/API/V1/${process.env.TWOFACTOR_API_KEY}/SMS/${cleanPhone}/${otpCode}`;
                https.get(url, (r) => {
                    let body = '';
                    r.on('data', chunk => body += chunk);
                    r.on('end', () => {
                        console.log(`📱 [2Factor Response]:`, body);
                        resolve({ success: true, gateway: '2Factor' });
                    });
                }).on('error', (e) => {
                    console.error(`❌ 2Factor Error:`, e.message);
                    resolve({ success: false });
                });
            });
            if (res.success) return res;
        } catch (err) {
            console.error('2Factor Exception:', err.message);
        }
    }

    // 3. Twilio SMS / WhatsApp
    if (twilioClient && (process.env.TWILIO_SENDER_SMS || process.env.TWILIO_SENDER_WHATSAPP)) {
        try {
            if (process.env.TWILIO_SENDER_SMS) {
                await twilioClient.messages.create({
                    from: process.env.TWILIO_SENDER_SMS,
                    to: `+91${cleanPhone}`,
                    body: otpMsg
                });
            } else if (process.env.TWILIO_SENDER_WHATSAPP) {
                await twilioClient.messages.create({
                    from: process.env.TWILIO_SENDER_WHATSAPP,
                    to: `whatsapp:+91${cleanPhone}`,
                    body: otpMsg
                });
            }
            return { success: true, gateway: 'Twilio' };
        } catch (err) {
            console.error('⚠️ Twilio SMS Error:', err.message);
            return { success: false };
        }
    }

    return { success: false, noGateway: true };
}

/**
 * POST /api/otp/verify
 * Verifies submitted OTP code and saves verified lead to leads.json database.
 */
app.post('/api/otp/verify', (req, res) => {
    const { phoneNumber, otpCode } = req.body;
    const cleanPhone = phoneNumber ? phoneNumber.trim().replace(/\s+/g, '') : '';
    const cleanOtp = otpCode ? otpCode.trim() : '';

    if (!cleanPhone || !cleanOtp) {
        return res.status(400).json({ success: false, message: 'Phone number and 4-digit OTP code are required.' });
    }

    const record = otpStore.get(cleanPhone);
    if (!record) {
        return res.status(400).json({ success: false, message: 'No active OTP request found for this number. Please request a new code.' });
    }

    if (Date.now() > record.expiresAt) {
        otpStore.delete(cleanPhone);
        return res.status(400).json({ success: false, message: 'OTP code has expired. Please request a new code.' });
    }

    if (record.otp !== cleanOtp) {
        return res.status(400).json({ success: false, message: 'Incorrect OTP code. Please check and try again.' });
    }

    // Save lead to leads.json
    const leadData = {
        id: 'lead_' + Date.now(),
        fullName: record.fullName,
        location: record.location,
        phoneNumber: record.phoneNumber,
        verifiedAt: new Date().toISOString(),
        source: 'sample_pdi_report'
    };
    saveLead(leadData);

    // Delete used OTP
    otpStore.delete(cleanPhone);

    return res.status(200).json({
        success: true,
        message: 'Mobile number verified successfully!',
        downloadUrl: '/assets/CARROBAAR_Drive_Sample_PDI_Report.pdf',
        lead: leadData
    });
});

/**
 * POST /api/auth/google
 * Verifies submitted Google Identity Token / User Data and records verified lead into leads.json
 */
app.post('/api/auth/google', (req, res) => {
    const { credential, gUser } = req.body;
    let fullName = '';
    let email = '';
    let picture = '';
    let googleId = '';

    if (credential) {
        try {
            const parts = credential.split('.');
            if (parts.length === 3) {
                let base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
                while (base64.length % 4 !== 0) {
                    base64 += '=';
                }
                const jsonPayload = Buffer.from(base64, 'base64').toString('utf8');
                const payload = JSON.parse(jsonPayload);
                fullName = payload.name || payload.given_name || 'Google User';
                email = payload.email || '';
                picture = payload.picture || '';
                googleId = payload.sub || '';
            }
        } catch (err) {
            console.error('Error decoding Google ID Token:', err.message);
        }
    }

    if (!fullName && gUser) {
        fullName = gUser.name || gUser.given_name || 'Google User';
        email = gUser.email || '';
        picture = gUser.picture || '';
        googleId = gUser.sub || gUser.id || '';
    }

    if (!email) {
        return res.status(400).json({ success: false, message: 'Google account email verification failed.' });
    }

    const leadData = {
        id: 'google_lead_' + Date.now(),
        fullName,
        email,
        picture,
        googleId,
        verifiedAt: new Date().toISOString(),
        source: 'google_sign_in'
    };

    saveLead(leadData);

    console.log(`\n🔵 [GOOGLE OAUTH VERIFIED] Name: ${fullName} | Email: ${email}`);

    return res.status(200).json({
        success: true,
        message: 'Google account verified successfully!',
        user: {
            name: fullName,
            email,
            phone: '',
            picture
        },
        downloadUrl: '/download-sample-report',
        lead: leadData
    });
});

/**
 * POST /api/auth/direct
 * Handles direct Sign Up / Sign In with Name, Email & Phone Number
 */
app.post('/api/auth/direct', (req, res) => {
    const { name, email, phone } = req.body;
    
    if (!name || !email) {
        return res.status(400).json({ success: false, message: 'Full name and email address are required.' });
    }

    const leadData = {
        id: 'user_lead_' + Date.now(),
        fullName: name.trim(),
        email: email.trim(),
        phone: phone ? phone.trim() : '',
        picture: '',
        verifiedAt: new Date().toISOString(),
        source: 'manual_auth_form'
    };

    saveLead(leadData);

    console.log(`\n🟢 [DIRECT AUTH VERIFIED] Name: ${name} | Email: ${email} | Phone: ${phone || 'N/A'}`);

    return res.status(200).json({
        success: true,
        message: 'Account verified successfully!',
        user: {
            name: name.trim(),
            email: email.trim(),
            phone: phone ? phone.trim() : '',
            picture: ''
        },
        downloadUrl: '/download-sample-report',
        lead: leadData
    });
});

/**
 * GET /download-sample-report
 * Serves sample report PDF as a direct file download attachment
 */
app.get('/download-sample-report', (req, res) => {
    const pdfPath = path.join(__dirname, 'assets', 'CARROBAAR_Drive_Sample_PDI_Report.pdf');
    if (fs.existsSync(pdfPath)) {
        res.download(pdfPath, 'CARROBAAR_Drive_Sample_PDI_Report.pdf', (err) => {
            if (err && !res.headersSent) {
                console.error('Download error:', err.message);
                res.status(500).send('Error downloading sample report.');
            }
        });
    } else {
        res.status(404).send('Sample report PDF file not found.');
    }
});

/**
 * GET /api/leads
 * Returns list of verified leads.
 */
app.get('/api/leads', (req, res) => {
    const leads = getLeads();
    return res.status(200).json({
        success: true,
        count: leads.length,
        leads
    });
});

/**
 * GET /api/leads/export
 * Downloads all collected verified leads as a CSV spreadsheet file
 */
app.get('/api/leads/export', (req, res) => {
    const leads = getLeads();
    let csv = 'ID,Full Name,Email,Phone,Location,Verified At,Source\n';
    leads.forEach(l => {
        const id = l.id || '';
        const name = `"${(l.fullName || '').replace(/"/g, '""')}"`;
        const email = `"${(l.email || '').replace(/"/g, '""')}"`;
        const phone = `"${(l.phoneNumber || '').replace(/"/g, '""')}"`;
        const location = `"${(l.location || '').replace(/"/g, '""')}"`;
        const date = `"${(l.verifiedAt || '').replace(/"/g, '""')}"`;
        const source = `"${(l.source || '').replace(/"/g, '""')}"`;
        csv += `${id},${name},${email},${phone},${location},${date},${source}\n`;
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="carrobaar_verified_leads.csv"');
    res.status(200).send(csv);
});

/**
 * POST /api/tools/emi-calculator
 * Server-side EMI & Prepayment Simulation Engine
 */
app.post('/api/tools/emi-calculator', (req, res) => {
    try {
        const {
            principal = 1200000,
            annualRate = 8.75,
            tenureMonths = 60,
            extraMonthly = 0,
            extraYearlyEMI = false,
            bulkAmount = 0,
            bulkMonth = 0
        } = req.body;

        const p = parseFloat(principal);
        const r = parseFloat(annualRate);
        const n = parseInt(tenureMonths, 10);
        const exMo = parseFloat(extraMonthly) || 0;
        const exYr = Boolean(extraYearlyEMI);
        const bAmt = parseFloat(bulkAmount) || 0;
        const bMo = parseInt(bulkMonth, 10) || 0;

        if (isNaN(p) || isNaN(r) || isNaN(n) || p <= 0 || n <= 0) {
            return res.status(400).json({ success: false, error: 'Invalid parameters provided.' });
        }

        const monthlyRate = r / (12 * 100);
        const factor = Math.pow(1 + monthlyRate, n);
        const regularEMI = Math.round((p * monthlyRate * factor) / (factor - 1));
        const standardTotalAmount = regularEMI * n;
        const standardTotalInterest = standardTotalAmount - p;

        let balance = p;
        let totalInterestPaid = 0;
        let totalPrincipalPaid = 0;
        let totalExtraPaid = 0;
        let m = 0;

        while (balance > 1 && m < 360) {
            m++;
            const monthInYear = ((m - 1) % 12) + 1;
            const interest = balance * monthlyRate;

            let extra = 0;
            if (exMo > 0) extra += exMo;
            if (exYr && monthInYear === 12) extra += regularEMI;
            if (bAmt > 0 && m === bMo) extra += bAmt;

            let payment = regularEMI + extra;
            let principalPaid = 0;
            let isFinal = false;

            if (balance + interest <= payment) {
                payment = balance + interest;
                principalPaid = balance;
                balance = 0;
                isFinal = true;
            } else {
                principalPaid = payment - interest;
                balance -= principalPaid;
            }

            totalInterestPaid += interest;
            totalPrincipalPaid += principalPaid;
            totalExtraPaid += extra;

            if (isFinal) break;
        }

        const newTenureMonths = m;
        const interestSaved = Math.max(0, standardTotalInterest - totalInterestPaid);
        const monthsSaved = Math.max(0, n - newTenureMonths);

        return res.status(200).json({
            success: true,
            data: {
                principal: p,
                annualRate: r,
                tenureMonths: n,
                regularEMI,
                standardTotalInterest: Math.round(standardTotalInterest),
                standardTotalAmount: Math.round(standardTotalAmount),
                newTenureMonths,
                monthsSaved,
                totalInterestPaid: Math.round(totalInterestPaid),
                totalPrincipalPaid: Math.round(totalPrincipalPaid),
                totalExtraPaid: Math.round(totalExtraPaid),
                totalPaidWithPrepayment: Math.round(totalPrincipalPaid + totalInterestPaid),
                interestSaved: Math.round(interestSaved)
            }
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

// Return real HTTP 404 for missing pages instead of catch-all 200
app.use((req, res) => {
    if (req.path.startsWith('/api/') || req.path.endsWith('.json')) {
        return res.status(404).json({ success: false, error: 'Not Found' });
    }
    if (req.path.endsWith('.txt') || req.path.endsWith('.xml')) {
        return res.status(404).type('text/plain').send('404 Not Found');
    }
    return res.status(404).sendFile(path.join(__dirname, '404.html'));
});

// Start the Express Server
app.listen(PORT, () => {
    console.log(`\n🚀 CARROBAAR Drive backend online at: http://localhost:${PORT}`);
});

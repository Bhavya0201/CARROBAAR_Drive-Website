/**
 * CARROBAAR Drive - Unified Pricing & Booking Component
 * Single Source of Truth driven by /pricing-config.json
 */
(function () {
    'use strict';

    const DEFAULT_WA = "917498013236";

    function formatINR(num) {
        return "₹" + Number(num).toLocaleString("en-IN");
    }

    async function loadPricingConfig() {
        const res = await fetch("/pricing-config.json", { cache: "no-cache" });
        if (!res.ok) throw new Error("Failed to load pricing-config.json");
        return res.json();
    }

    const PRIMARY_HUBS = new Set(["Anand / Karamsad", "Vadodara", "Halol", "Nadiad"]);

    function buildCityOptionsHtml(config, preselectCity) {
        let html = `<option value="">-- Select Your City / Location First --</option>`;

        const allCities = [
            ...config.cities.map(c => c.name),
            ...config.fartherCities
        ].sort((a, b) => a.localeCompare(b));

        allCities.forEach(name => {
            const label = PRIMARY_HUBS.has(name) ? `${name} (Primary Hub)` : name;
            const sel = preselectCity === name ? "selected" : "";
            html += `<option value="${name}" ${sel}>${label}</option>`;
        });

        const othersSel = preselectCity === "Others" ? "selected" : "";
        html += `<option value="Others" ${othersSel}>Others</option>`;
        return html;
    }

    function mountUnifiedComponent(root, config) {
        const preselectCity = root.getAttribute("data-preselect-city") || "";
        const preselectCat = root.getAttribute("data-preselect-category") || "new";
        const preselectSeg = root.getAttribute("data-preselect-segment") || "hatchback";

        let state = {
            city: preselectCity,
            category: preselectCat,
            segment: preselectSeg
        };

        root.innerHTML = `
            <div class="unified-booking-card">
                <div class="unified-step-header">
                    <span class="unified-step-badge">Step 1</span>
                    <h3 class="unified-step-title">Select City, Vehicle Type &amp; Segment</h3>
                </div>

                <div class="unified-controls-grid">
                    <div class="unified-field">
                        <label for="unified-city-select">1. City / Inspection Location *</label>
                        <select id="unified-city-select" class="form-control unified-select">
                            ${buildCityOptionsHtml(config, state.city)}
                        </select>
                    </div>

                    <div class="unified-field">
                        <label>2. Inspection Type *</label>
                        <div class="unified-pill-group" id="unified-category-pills">
                            ${config.categories.map(cat => `
                                <button type="button" class="unified-pill ${state.category === cat.id ? 'active' : ''}" data-category="${cat.id}">
                                    ${cat.label}
                                </button>
                            `).join("")}
                        </div>
                    </div>

                    <div class="unified-field unified-field-full">
                        <label>3. Vehicle Segment *</label>
                        <div class="unified-segment-grid" id="unified-segment-pills">
                            ${config.segments.map(seg => `
                                <button type="button" class="unified-seg-btn ${state.segment === seg.id ? 'active' : ''}" data-segment="${seg.id}">
                                    <span class="seg-name">${seg.label}</span>
                                    ${seg.priceBand ? `<span class="seg-band" style="display:inline-block;font-size:0.7rem;font-weight:700;color:#6D28D9;background:#F3E8FF;padding:2px 7px;border-radius:999px;margin:2px 0 4px;">${seg.priceBand}</span>` : ''}
                                    <span class="seg-ex">${seg.examples}</span>
                                </button>
                            `).join("")}
                        </div>
                    </div>
                </div>

                <!-- Dynamic Price Reveal Area -->
                <div class="unified-price-box" id="unified-price-box">
                    <div class="unified-price-prompt" id="unified-price-prompt">
                        <i data-lucide="map-pin"></i>
                        <span>Select your city above to reveal exact all-inclusive doorstep pricing</span>
                    </div>
                    <div class="unified-price-revealed" id="unified-price-revealed" style="display: none;">
                        <div class="unified-price-meta">
                            <span class="unified-price-selection" id="unified-price-selection"></span>
                            <span class="unified-price-sub" id="unified-price-sub">All-inclusive doorstep inspection &amp; digital report same day</span>
                        </div>
                        <div class="unified-price-value" id="unified-price-value"></div>
                    </div>
                    <div class="unified-outstation-card" id="unified-outstation-card" style="display: none;">
                        <span class="outstation-pill">Special Outstation Visit</span>
                        <div class="outstation-header-row">
                            <h4 class="outstation-headline">Custom Quote</h4>
                            <span class="outstation-city-tag" id="outstation-city-tag"></span>
                        </div>
                        <p class="outstation-note" id="outstation-note"></p>
                    </div>
                </div>

                <!-- Customer Details + Dynamic CTA -->
                <form class="unified-lead-form" id="unified-lead-form" toolname="book_car_inspection" tooldescription="Book a 300+ point New Car PDI, Used Car Inspection, or Automotive Consultation across Gujarat cities." novalidate>
                    <div class="form-group-row">
                        <div class="form-group">
                            <label for="unified-name">Full Name *</label>
                            <input type="text" id="unified-name" class="form-control" placeholder="Enter your name" required>
                        </div>
                        <div class="form-group">
                            <label for="unified-phone">Phone / WhatsApp *</label>
                            <input type="tel" id="unified-phone" class="form-control" placeholder="10-digit mobile number" required maxlength="10">
                        </div>
                    </div>
                    <div class="form-group-row">
                        <div class="form-group">
                            <label for="unified-model">Car Brand &amp; Model (Optional)</label>
                            <input type="text" id="unified-model" class="form-control" placeholder="e.g. Tata Nexon / Hyundai Creta">
                        </div>
                        <div class="form-group">
                            <label for="unified-date">Preferred Date *</label>
                            <input type="date" id="unified-date" class="form-control" required>
                        </div>
                    </div>
                    <div class="unified-cta-row">
                        <button type="submit" id="unified-submit-btn" class="btn btn-primary btn-lg unified-cta-btn">
                            <span id="unified-cta-text">Book Inspection on WhatsApp</span>
                            <i data-lucide="arrow-right"></i>
                        </button>
                    </div>
                    <div id="unified-form-error" class="error-message" style="display: none; margin-top: 0.5rem;"></div>
                </form>
            </div>
        `;

        const citySelect = root.querySelector("#unified-city-select");
        const catBtns = root.querySelectorAll("#unified-category-pills .unified-pill");
        const segBtns = root.querySelectorAll("#unified-segment-pills .unified-seg-btn");
        const promptEl = root.querySelector("#unified-price-prompt");
        const revealedEl = root.querySelector("#unified-price-revealed");
        const outstationCard = root.querySelector("#unified-outstation-card");
        const outstationCityTag = root.querySelector("#outstation-city-tag");
        const outstationNote = root.querySelector("#outstation-note");
        const priceBox = root.querySelector("#unified-price-box");
        const selectionEl = root.querySelector("#unified-price-selection");
        const subEl = root.querySelector("#unified-price-sub");
        const valueEl = root.querySelector("#unified-price-value");
        const submitBtn = root.querySelector("#unified-submit-btn");
        const ctaTextEl = root.querySelector("#unified-cta-text");
        const dateInput = root.querySelector("#unified-date");
        const form = root.querySelector("#unified-lead-form");
        const errorEl = root.querySelector("#unified-form-error");

        if (dateInput) {
            const tomorrow = new Date();
            tomorrow.setDate(tomorrow.getDate() + 1);
            const tStr = tomorrow.toISOString().split("T")[0];
            dateInput.min = tStr;
            if (!dateInput.value) dateInput.value = tStr;
        }

        function getPricingResult() {
            if (!state.city) return { hasCity: false };
            const cityObj = config.cities.find(c => c.name === state.city);
            const catObj = config.categories.find(c => c.id === state.category);
            const segObj = config.segments.find(s => s.id === state.segment);

            if (state.category === "consultation") {
                const amount = (config.consultationRates && config.consultationRates[state.segment]) || 999;
                return {
                    hasCity: true,
                    isCustomQuote: false,
                    isConsultation: true,
                    cityName: state.city,
                    categoryLabel: catObj ? catObj.label : "Automotive Consultation",
                    segmentLabel: segObj ? segObj.label : state.segment,
                    amount: amount,
                    priceText: formatINR(amount)
                };
            }

            if (!cityObj) {
                return {
                    hasCity: true,
                    isCustomQuote: true,
                    cityName: state.city,
                    categoryLabel: catObj ? catObj.label : state.category,
                    segmentLabel: segObj ? segObj.label : state.segment,
                    priceText: "Request Pricing"
                };
            }

            const tier = config.tiers[cityObj.tier];
            const amount = tier[state.category][state.segment];
            return {
                hasCity: true,
                isCustomQuote: false,
                cityName: cityObj.name,
                categoryLabel: catObj ? catObj.label : state.category,
                segmentLabel: segObj ? segObj.label : state.segment,
                amount: amount,
                priceText: formatINR(amount)
            };
        }

        function renderState() {
            const res = getPricingResult();
            if (!res.hasCity) {
                promptEl.style.display = "flex";
                revealedEl.style.display = "none";
                outstationCard.style.display = "none";
                priceBox.classList.remove("is-outstation-mode");
                submitBtn.classList.remove("btn-custom-quote-pulse");
                ctaTextEl.textContent = "Book Inspection on WhatsApp";
                return;
            }

            promptEl.style.display = "none";

            if (res.isCustomQuote) {
                revealedEl.style.display = "none";
                outstationCard.style.display = "block";
                priceBox.classList.add("is-outstation-mode");
                const locText = res.cityName === "Others" ? "your location" : res.cityName;
                outstationCityTag.textContent = `${res.categoryLabel} • ${res.segmentLabel}`;
                if (state.segment === "luxury" || state.segment === "premium_suv" || state.segment === "ev") {
                    priceBox.classList.add("is-premium-outstation");
                    outstationNote.textContent = `We don't outsource to third-party freelancers—our own trained engineering team travels directly to ${locText} for Luxury, Premium & EV inspections. Share your car model and target date below for priority scheduling and a custom quote.`;
                } else {
                    priceBox.classList.remove("is-premium-outstation");
                    outstationNote.textContent = `We never rely on 3rd-party inspectors—our own trained team travels from our Anand / Vadodara hubs, and we're actively expanding to ${locText}. For your specific requirement, message us below and we'll happily discuss availability and a custom quote.`;
                }
                ctaTextEl.textContent = "Request Custom Quote on WhatsApp";
                submitBtn.classList.add("btn-custom-quote-pulse");
            } else {
                outstationCard.style.display = "none";
                priceBox.classList.remove("is-outstation-mode");
                revealedEl.style.display = "flex";
                selectionEl.textContent = `${res.cityName} • ${res.categoryLabel} • ${res.segmentLabel}`;
                valueEl.textContent = res.priceText;
                valueEl.classList.remove("is-custom-quote");
                subEl.textContent = res.isConsultation
                    ? "1-hour personal buying consultation — budget, variant & deal review"
                    : ((state.segment === "luxury" || state.segment === "premium_suv")
                        ? "Premium / Luxury approach: time doesn't matter, your satisfaction does • Same-Day digital report"
                        : "Thorough inspection (min. 1.5 hrs — never rushed) & Same-Day digital report");
                ctaTextEl.textContent = res.isConsultation
                    ? `Book Consultation (${res.priceText})`
                    : `Book Inspection (${res.priceText})`;
                submitBtn.classList.remove("btn-custom-quote-pulse");
            }
        }

        citySelect.addEventListener("change", (e) => {
            state.city = e.target.value;
            renderState();
        });

        catBtns.forEach(btn => {
            btn.addEventListener("click", () => {
                catBtns.forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                state.category = btn.getAttribute("data-category");
                renderState();
            });
        });

        segBtns.forEach(btn => {
            btn.addEventListener("click", () => {
                segBtns.forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                state.segment = btn.getAttribute("data-segment");
                renderState();
            });
        });

        form.addEventListener("submit", (e) => {
            e.preventDefault();
            errorEl.style.display = "none";

            if (!state.city) {
                errorEl.textContent = "Please select your City / Location first.";
                errorEl.style.display = "block";
                citySelect.focus();
                return;
            }

            const name = root.querySelector("#unified-name").value.trim();
            const phone = root.querySelector("#unified-phone").value.trim();
            const model = root.querySelector("#unified-model").value.trim() || "Not specified";
            const date = dateInput.value || "Flexible";

            if (!name || !/^[0-9]{10}$/.test(phone)) {
                errorEl.textContent = "Please enter your name and a valid 10-digit mobile number.";
                errorEl.style.display = "block";
                return;
            }

            const res = getPricingResult();
            const waNum = config.whatsappNumber || DEFAULT_WA;
            let msg = "";
            if (res.isCustomQuote) {
                const catShort = state.category === "used" ? "Used" : (state.category === "consultation" ? "Consultation" : "New");
                const locText = res.cityName === "Others" ? "my location" : res.cityName;
                msg = `Hi CARROBAAR Drive, I have a specific outstation requirement and would like to request a quote for a ${catShort} ${res.segmentLabel} inspection in ${locText}. Car Model: ${model} | Target Date: ${date} | Name: ${name} (${phone})`;
            } else {
                msg = `Hi CARROBAAR Drive, I want to book an inspection:\n` +
                    `• City: ${res.cityName}\n` +
                    `• Type: ${res.categoryLabel}\n` +
                    `• Segment: ${res.segmentLabel}\n` +
                    `• Quoted Price: ${res.priceText}\n` +
                    `• Car Model: ${model}\n` +
                    `• Preferred Date: ${date}\n` +
                    `• Name: ${name} (${phone})`;
            }

            window.open(`https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
        });

        renderState();
        if (window.lucide) window.lucide.createIcons();
    }

    document.addEventListener("DOMContentLoaded", async () => {
        const roots = document.querySelectorAll("[data-unified-booking]");
        if (!roots.length) return;
        try {
            const config = await loadPricingConfig();
            roots.forEach(root => mountUnifiedComponent(root, config));
        } catch (err) {
            console.error("Unified Booking Component error:", err);
        }
    });
})();

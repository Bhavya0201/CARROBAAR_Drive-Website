/**
 * CARROBAAR Drive - Vehicle VIN Decoder Engine
 * Decodes 17-digit (and extended 19-digit Hyundai/Kia India) VINs with strict Brand-to-WMI interlock validation.
 */

(function () {
    'use strict';

    // Hyundai & Kia India exact sequences (skips I, O, Q, U, Z for year; skips I for month)
    const HYUNDAI_KIA_YEAR_SEQ = 'ABCDEFGHJKLMNPRSTVWXY1234'; // 2010–2034
    const HYUNDAI_KIA_MONTH_SEQ = 'ABCDEFGHJKLM';             // Jan–Dec
    const MONTHS = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ];

    // Modular Brand → Allowed WMI Prefixes (first 3 characters)
    // Add new brands or plant prefixes here easily.
    const BRAND_WMI_MAP = {
        hyundai:    ['MAL'],
        kia:        ['MZB', 'KNA'],
        maruti:     ['MA3', 'MBH'],
        tata:       ['MAT'],
        mahindra:   ['MA1', 'MAH'],
        honda:      ['MAK', 'ME4', 'MHR'],
        toyota:     ['MBJ', 'AHT', 'MHF'],
        skoda:      ['TMB', 'MEX'],
        volkswagen: ['MEX', 'WVW'],
        mg:         ['MZ7', 'LSJ', 'LJ8'],
        renault:    ['MEE', 'MCA'],
        nissan:     ['MDH'],
        ford:       ['MAJ', 'MNB', 'MA6'],
        fiat:       ['MCA', 'ZFA'],
        jeep:       ['MCA', '3D7', '1C4'],
        citroen:    ['MBL', 'VR7', 'M3L'],
        chevrolet:  ['MA6', 'KL1'],
        mitsubishi: ['JMB', 'MMT']
    };

    // WMI (World Manufacturer Identifier) Brand Auto-Detection Map
    const WMI_MAP = {
        'MAL': 'hyundai',
        'MZB': 'kia',
        'KNA': 'kia',
        'MA3': 'maruti',
        'MBH': 'maruti',
        'MAT': 'tata',
        'MA1': 'mahindra',
        'MAH': 'mahindra',
        'MAK': 'honda',
        'ME4': 'honda',
        'MHR': 'honda',
        'MBJ': 'toyota',
        'AHT': 'toyota',
        'MHF': 'toyota',
        'TMB': 'skoda',
        'MEX': 'volkswagen',
        'WVW': 'volkswagen',
        'MZ7': 'mg',
        'LSJ': 'mg',
        'LJ8': 'mg',
        'MEE': 'renault',
        'MDH': 'nissan',
        'MAJ': 'ford',
        'MNB': 'ford',
        'MA6': 'chevrolet',
        'KL1': 'chevrolet',
        'MCA': 'jeep',
        '3D7': 'jeep',
        '1C4': 'jeep',
        'ZFA': 'fiat',
        'MBL': 'citroen',
        'VR7': 'citroen',
        'M3L': 'citroen',
        'JMB': 'mitsubishi',
        'MMT': 'mitsubishi'
    };

    // Manufacturer Decoding Rules
    const BRAND_RULES = {
        tata: {
            name: "Tata Motors",
            yearPos: 10,
            monthPos: 12,
            notes: "10th character is Year, 12th character is Month."
        },
        maruti: {
            name: "Maruti Suzuki",
            yearPos: 10,
            monthPos: 11,
            notes: "10th character is Year, 11th character is Month."
        },
        hyundai: {
            name: "Hyundai",
            yearPos: 10,
            monthPos: 19,
            isHyundaiKia: true,
            notes: "Hyundai India uses a 19-character VIN: 10th character is Year (A=2010…4=2034), 19th character after '*' is Month (A=Jan…M=Dec, skips I)."
        },
        kia: {
            name: "Kia",
            yearPos: 10,
            monthPos: 19,
            isHyundaiKia: true,
            notes: "Kia India uses the same 19-character VIN format as Hyundai: 10th character is Year (A=2010…4=2034), 19th character after '*' is Month (A=Jan…M=Dec, skips I)."
        },
        mahindra: {
            name: "Mahindra",
            yearPos: 10,
            monthPos: 12,
            notes: "10th character is Year, 11th is Assembly Plant, 12th is Month."
        },
        honda: {
            name: "Honda",
            yearPos: 10,
            monthPos: 9,
            notes: "10th character is Year, 9th character is Month."
        },
        skoda: {
            name: "Skoda",
            yearPos: 10,
            monthPos: 6,
            notes: "10th character is Model Year, 6th character is Month."
        },
        volkswagen: {
            name: "Volkswagen",
            yearPos: 10,
            monthPos: 4,
            isVW: true,
            notes: "4th character is Month, 5th & 6th characters (or 10th) indicate Calendar/Model Year."
        },
        toyota: {
            name: "Toyota",
            yearPos: 10,
            monthPos: 11,
            notes: "10th character is Year. Month varies by factory tag/seatbelt label."
        },
        ford: {
            name: "Ford",
            yearPos: 11,
            monthPos: 12,
            notes: "11th character is Year, 12th character is Month."
        },
        renault: {
            name: "Renault",
            yearPos: 10,
            monthPos: 11,
            notes: "10th character is Year, 11th character is Month."
        },
        nissan: {
            name: "Nissan",
            yearPos: 10,
            monthPos: 11,
            notes: "10th character is Year, 11th character is Month."
        },
        mg: {
            name: "MG Motor",
            yearPos: 10,
            monthPos: 11,
            notes: "10th character is Year, 11th character is Month."
        },
        jeep: {
            name: "Jeep",
            yearPos: 10,
            monthPos: 11,
            notes: "10th character is Year, 11th character is Month."
        },
        citroen: {
            name: "Citroen",
            yearPos: 10,
            monthPos: 11,
            notes: "10th character is Year, 11th character is Month."
        },
        fiat: {
            name: "Fiat",
            yearPos: 19,
            monthPos: 18,
            fallbackYearPos: 10,
            fallbackMonthPos: 11,
            notes: "Fiat uses longer 20-character VINs with Month at 18th and Year at 19-20th positions."
        },
        chevrolet: {
            name: "Chevrolet",
            yearPos: 9,
            monthPos: 7,
            notes: "Effective Feb 2011+: 9th character is Year, 7th character is Month."
        },
        mitsubishi: {
            name: "Mitsubishi",
            yearPos: 10,
            monthPos: 11,
            notes: "10th character is Year, 11th character is Month."
        },
        generic: {
            name: "Standard ISO 3779 (General)",
            yearPos: 10,
            monthPos: 11,
            notes: "Standard ISO 3779 standard (10th Year, 11th Month)."
        }
    };

    // Standard Year Mapping (2010–2034)
    const YEAR_MAP = {
        'A': 2010, 'B': 2011, 'C': 2012, 'D': 2013, 'E': 2014,
        'F': 2015, 'G': 2016, 'H': 2017, 'J': 2018, 'K': 2019,
        'L': 2020, 'M': 2021, 'N': 2022, 'P': 2023, 'R': 2024,
        'S': 2025, 'T': 2026, 'V': 2027, 'W': 2028, 'X': 2029,
        'Y': 2030, '1': 2031, '2': 2032, '3': 2033, '4': 2034,
        '5': 2005, '6': 2006, '7': 2007, '8': 2008, '9': 2009, '0': 2010
    };

    // Standard Month Mapping
    const MONTH_MAP = {
        'A': 'January',
        'B': 'February',
        'C': 'March',
        'D': 'April',
        'E': 'May',
        'F': 'June',
        'G': 'July',
        'H': 'August',
        'J': 'September',
        'K': 'October',
        'L': 'November',
        'M': 'December',
        'N': 'November',
        'P': 'December',
        '1': 'January',
        '2': 'February',
        '3': 'March',
        '4': 'April',
        '5': 'May',
        '6': 'June',
        '7': 'July',
        '8': 'August',
        '9': 'September',
        '0': 'October',
        'X': 'October',
        'O': 'October'
    };

    function sanitizeVin(raw) {
        return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9*]/g, '');
    }

    function validateBrandVinInterlock(selectedBrand, vin) {
        const cleanVin = sanitizeVin(vin);
        if (!selectedBrand || selectedBrand === 'auto' || selectedBrand === 'generic' || cleanVin.length < 3) {
            return { valid: true };
        }
        const allowedPrefixes = BRAND_WMI_MAP[selectedBrand];
        if (!allowedPrefixes || !allowedPrefixes.length) {
            return { valid: true };
        }
        const prefix = cleanVin.substring(0, 3);
        if (allowedPrefixes.includes(prefix)) {
            return { valid: true };
        }
        const detectedKey = WMI_MAP[prefix];
        const selectedName = (BRAND_RULES[selectedBrand] && BRAND_RULES[selectedBrand].name) || selectedBrand;
        if (detectedKey && BRAND_RULES[detectedKey]) {
            return {
                valid: false,
                prefix,
                detectedBrand: detectedKey,
                message: `Brand mismatch: This VIN belongs to ${BRAND_RULES[detectedKey].name} (${prefix}), but ${selectedName} is selected. Please select the correct brand.`
            };
        }
        return {
            valid: false,
            prefix,
            detectedBrand: null,
            message: `Brand mismatch: Prefix '${prefix}' does not match ${selectedName} (expected ${allowedPrefixes.join(' / ')}). Please select the correct brand.`
        };
    }

    function decodeHyundaiKia(cleanVin) {
        const yearChar = cleanVin[9] || '';
        const yIdx = HYUNDAI_KIA_YEAR_SEQ.indexOf(yearChar);
        const decodedYear = yIdx >= 0 ? (2010 + yIdx) : null;

        let monthChar = '';
        let decodedMonth = null;
        if (cleanVin.length >= 19) {
            monthChar = cleanVin[18] || '';
            const mIdx = HYUNDAI_KIA_MONTH_SEQ.indexOf(monthChar);
            decodedMonth = mIdx >= 0 ? MONTHS[mIdx] : 'Invalid month code';
        } else {
            decodedMonth = 'Month code missing (19th char required after *)';
        }

        return {
            yearCode: yearChar,
            decodedYear,
            monthCode: monthChar || '—',
            decodedMonth
        };
    }

    // Export reusable engine for Node/tests
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            BRAND_WMI_MAP,
            WMI_MAP,
            BRAND_RULES,
            HYUNDAI_KIA_YEAR_SEQ,
            HYUNDAI_KIA_MONTH_SEQ,
            sanitizeVin,
            validateBrandVinInterlock,
            decodeHyundaiKia
        };
    }

    if (typeof document === 'undefined') return;

    // Initialize VIN Decoder DOM events
    document.addEventListener("DOMContentLoaded", () => {
        const vinInput = document.getElementById("vin-input");
        const brandSelect = document.getElementById("brand-select");
        const decodeBtn = document.getElementById("btn-decode-vin");
        const resetBtn = document.getElementById("btn-reset-vin");
        const charCount = document.getElementById("vin-char-counter");
        const previewBoxesContainer = document.getElementById("vin-preview-boxes");
        const errorAlert = document.getElementById("vin-error-alert");

        if (!vinInput) return;

        function setDecodeBlocked(blocked, msg) {
            if (decodeBtn) {
                decodeBtn.disabled = blocked;
                decodeBtn.setAttribute("aria-disabled", String(blocked));
                decodeBtn.style.opacity = blocked ? "0.55" : "";
                decodeBtn.style.cursor = blocked ? "not-allowed" : "";
            }
            if (blocked && msg) {
                showVinError(msg);
                const placeholderEl = document.getElementById("res-placeholder-card");
                const activeResultEl = document.getElementById("res-active-content");
                if (placeholderEl) placeholderEl.style.display = "flex";
                if (activeResultEl) activeResultEl.style.display = "none";
            } else if (!blocked) {
                hideVinError();
            }
        }

        function runInterlockCheck(cleanVin) {
            const selectedBrand = brandSelect ? brandSelect.value : "auto";
            const check = validateBrandVinInterlock(selectedBrand, cleanVin);
            if (!check.valid) {
                setDecodeBlocked(true, check.message);
                return false;
            }
            setDecodeBlocked(false);
            return true;
        }

        // Preserve '*' for Hyundai/Kia 19-char chassis numbers
        vinInput.addEventListener("input", (e) => {
            const val = sanitizeVin(e.target.value);
            e.target.value = val;

            if (charCount) {
                charCount.textContent = `${val.length} / 17+`;
                if (val.length >= 17) {
                    charCount.classList.add("valid-length");
                } else {
                    charCount.classList.remove("valid-length");
                }
            }

            // Auto-detect brand hint when dropdown is set to "auto"
            const hint = document.getElementById("brand-autodetect-hint");
            if (brandSelect && brandSelect.value === "auto" && val.length >= 3) {
                const wmi = val.substring(0, 3);
                if (WMI_MAP[wmi] && BRAND_RULES[WMI_MAP[wmi]]) {
                    if (hint) {
                        hint.textContent = `Auto-detected: ${BRAND_RULES[WMI_MAP[wmi]].name}`;
                        hint.style.display = "block";
                    }
                } else if (hint) {
                    hint.style.display = "none";
                }
            } else if (hint) {
                hint.style.display = "none";
            }

            renderVinPreview(val);
            runInterlockCheck(val);
        });

        function handleDecodeRequest(e) {
            if (e) e.preventDefault();
            decodeVin(false);
        }

        vinInput.addEventListener("keypress", (e) => {
            if (e.key === "Enter") {
                handleDecodeRequest(e);
            }
        });

        if (decodeBtn) {
            decodeBtn.addEventListener("click", handleDecodeRequest);
        }

        if (brandSelect) {
            brandSelect.addEventListener("change", () => {
                const cleanVal = sanitizeVin(vinInput.value);
                renderVinPreview(cleanVal);
                const ok = runInterlockCheck(cleanVal);
                if (ok && cleanVal.length >= 17) {
                    decodeVin(false);
                }
            });
        }

        // Support 1-click sample VIN chips
        document.querySelectorAll(".vin-sample-chip").forEach(chip => {
            chip.addEventListener("click", () => {
                const sampleVin = sanitizeVin(chip.getAttribute("data-vin") || "");
                const sampleBrand = chip.getAttribute("data-brand") || "auto";
                if (brandSelect && brandSelect.querySelector(`option[value="${sampleBrand}"]`)) {
                    brandSelect.value = sampleBrand;
                }
                vinInput.value = sampleVin;
                if (charCount) {
                    charCount.textContent = `${sampleVin.length} / 17+`;
                    charCount.classList.add("valid-length");
                }
                const hint = document.getElementById("brand-autodetect-hint");
                if (hint) hint.style.display = "none";
                renderVinPreview(sampleVin);
                if (runInterlockCheck(sampleVin)) {
                    decodeVin(false);
                }
            });
        });

        if (resetBtn) {
            resetBtn.addEventListener("click", resetVinForm);
        }

        function initVinDecoderState() {
            const urlParams = new URLSearchParams(window.location.search);
            const paramBrand = urlParams.get("brand");
            const paramVin = sanitizeVin(urlParams.get("vin") || "");
            const defaultBrand = (brandSelect && brandSelect.getAttribute("data-default-brand")) || paramBrand;
            if (brandSelect && defaultBrand && brandSelect.querySelector(`option[value="${defaultBrand}"]`)) {
                brandSelect.value = defaultBrand;
            }

            if (paramVin && paramVin.length >= 17) {
                vinInput.value = paramVin;
                if (charCount) {
                    charCount.textContent = `${paramVin.length} / 17+`;
                    charCount.classList.add("valid-length");
                }
                renderVinPreview(paramVin);
                if (runInterlockCheck(paramVin)) {
                    decodeVin(false);
                }
                return;
            }

            const sampleAttr = vinInput.getAttribute("data-sample-vin");
            const initialVin = sanitizeVin(sampleAttr || "MA3JMTB1SSCC74788");
            if (!vinInput.value) {
                vinInput.value = initialVin;
                if (charCount) {
                    charCount.textContent = `${initialVin.length} / 17+`;
                    charCount.classList.add("valid-length");
                }
                renderVinPreview(initialVin);
                if (runInterlockCheck(initialVin)) {
                    decodeVin(true);
                }
            }
        }

        initVinDecoderState();

        function resetVinForm() {
            if (vinInput) vinInput.value = "";
            if (brandSelect) brandSelect.value = "auto";
            if (charCount) {
                charCount.textContent = "0 / 17+";
                charCount.classList.remove("valid-length");
            }
            setDecodeBlocked(false);

            const placeholderEl = document.getElementById("res-placeholder-card");
            const activeResultEl = document.getElementById("res-active-content");
            if (placeholderEl) placeholderEl.style.display = "flex";
            if (activeResultEl) activeResultEl.style.display = "none";

            const hint = document.getElementById("brand-autodetect-hint");
            if (hint) hint.style.display = "none";
            renderVinPreview("");
        }

        function renderVinPreview(vin) {
            if (!previewBoxesContainer) return;
            previewBoxesContainer.innerHTML = "";

            const selectedBrandKey = getEffectiveBrandKey(vin);
            const rule = BRAND_RULES[selectedBrandKey] || BRAND_RULES.generic;

            const yearPos = rule.yearPos;
            let monthPos = rule.monthPos;
            if (vin.length < 19 && rule.fallbackMonthPos) {
                monthPos = rule.fallbackMonthPos;
            }

            const displayLength = Math.max(17, vin.length);
            for (let i = 1; i <= displayLength; i++) {
                const box = document.createElement("div");
                box.className = "vin-preview-box";
                const char = vin[i - 1] || "";
                box.textContent = char;

                if (i === yearPos) {
                    box.classList.add("box-year");
                    box.title = `Position ${i}: Year Code`;
                } else if (i === monthPos) {
                    box.classList.add("box-month");
                    box.title = `Position ${i}: Month Code`;
                }

                const label = document.createElement("span");
                label.className = "box-index-label";
                label.textContent = i;
                box.appendChild(label);

                previewBoxesContainer.appendChild(box);
            }
        }

        function getEffectiveBrandKey(vin) {
            if (brandSelect && brandSelect.value !== "auto") {
                return brandSelect.value;
            }
            if (vin && vin.length >= 3) {
                const wmi = vin.substring(0, 3);
                if (WMI_MAP[wmi]) {
                    return WMI_MAP[wmi];
                }
            }
            return "generic";
        }

        function decodeVin(isPreview = false) {
            const vin = sanitizeVin(vinInput.value);
            vinInput.value = vin;

            if (!vin) {
                showVinError("Please enter your 17-digit (or 19-digit for Hyundai/Kia) Vehicle Identification Number (VIN).");
                return;
            }

            // Strict Brand-to-VIN Interlock Check
            if (!runInterlockCheck(vin)) {
                return;
            }

            if (vin.length < 17) {
                showVinError(`Your VIN currently has ${vin.length} characters. A standard VIN requires at least 17 characters.`);
                return;
            }

            hideVinError();

            const brandKey = getEffectiveBrandKey(vin);
            const rule = BRAND_RULES[brandKey] || BRAND_RULES.generic;

            let yearPos = rule.yearPos;
            let monthPos = rule.monthPos;
            let yearCode = '';
            let decodedYear = null;
            let monthCode = '';
            let decodedMonth = null;

            if (rule.isHyundaiKia) {
                const hk = decodeHyundaiKia(vin);
                yearCode = hk.yearCode;
                decodedYear = hk.decodedYear;
                monthCode = hk.monthCode;
                decodedMonth = hk.decodedMonth;
            } else {
                if (vin.length < 19 && rule.fallbackMonthPos) {
                    monthPos = rule.fallbackMonthPos;
                }
                if (vin.length < 19 && rule.fallbackYearPos) {
                    yearPos = rule.fallbackYearPos;
                }

                yearCode = vin[yearPos - 1] || '';
                decodedYear = YEAR_MAP[yearCode] || null;

                if (rule.isVW && vin.length >= 6) {
                    const vwYearPair = vin.substring(4, 6);
                    if (/^\d{2}$/.test(vwYearPair)) {
                        const parsed = parseInt(vwYearPair, 10);
                        if (parsed >= 10 && parsed <= 35) {
                            decodedYear = 2000 + parsed;
                        }
                    }
                }

                monthCode = vin[monthPos - 1] || '';
                decodedMonth = MONTH_MAP[monthCode] || null;
            }

            displayVinResults({
                vin,
                brandName: rule.name,
                year: decodedYear || 'Unknown / Check Placard',
                month: decodedMonth || 'Unknown / Check Placard',
                yearPos,
                monthPos,
                yearCode,
                monthCode,
                notes: rule.notes,
                isPreview
            });
        }

        function displayVinResults(res) {
            const vinCodeEl = document.getElementById("res-vin-code");
            if (!vinCodeEl) return;

            vinCodeEl.textContent = res.vin;
            document.getElementById("res-brand-name").textContent = res.brandName;
            document.getElementById("res-prod-month").textContent = res.month;
            document.getElementById("res-prod-year").textContent = res.year;
            document.getElementById("res-year-pos-info").textContent = `Position ${res.yearPos} (Code: '${res.yearCode}')`;
            document.getElementById("res-month-pos-info").textContent = `Position ${res.monthPos} (Code: '${res.monthCode}')`;
            document.getElementById("res-brand-notes").textContent = res.notes || "Standard decoding rules applied.";

            let previewBadge = document.getElementById("res-preview-pill");
            if (res.isPreview) {
                if (!previewBadge) {
                    previewBadge = document.createElement("span");
                    previewBadge.id = "res-preview-pill";
                    previewBadge.style.cssText = "display: inline-block; font-size: 0.72rem; font-weight: 800; color: #7E22CE; background: #F3E8FF; border: 1px solid #C084FC; padding: 2px 8px; border-radius: 6px; margin-left: 8px; vertical-align: middle;";
                    previewBadge.textContent = "SAMPLE PREVIEW";
                    vinCodeEl.parentNode.appendChild(previewBadge);
                } else {
                    previewBadge.style.display = "inline-block";
                }
            } else if (previewBadge) {
                previewBadge.style.display = "none";
            }

            const currentYear = new Date().getFullYear();

            let freshnessBadge = document.getElementById("res-freshness-badge");
            if (freshnessBadge) {
                if (typeof res.year === 'number') {
                    const yearDiff = currentYear - res.year;
                    if (yearDiff === 0) {
                        freshnessBadge.className = "freshness-badge fresh-stock";
                        freshnessBadge.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> Fresh Factory Stock (${res.year})`;
                    } else if (yearDiff === 1) {
                        freshnessBadge.className = "freshness-badge moderate-stock";
                        freshnessBadge.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg> Moderate Stock (~1 Year Old)`;
                    } else {
                        freshnessBadge.className = "freshness-badge old-stock";
                        freshnessBadge.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> Older Stock (${yearDiff} Years Old - Thorough PDI Advised)`;
                    }
                } else {
                    freshnessBadge.className = "freshness-badge neutral-stock";
                    freshnessBadge.innerHTML = `Verify exact tag in engine bay`;
                }
            }

            const activeResultEl = document.getElementById("res-active-content");
            let postDecodeCta = document.getElementById("res-pdi-cta-box");
            if (activeResultEl && !postDecodeCta) {
                postDecodeCta = document.createElement("div");
                postDecodeCta.id = "res-pdi-cta-box";
                postDecodeCta.style.cssText = "margin-top: 1rem; padding: 0.9rem 1rem; border-radius: 12px; background: linear-gradient(135deg, #FFF7ED 0%, #FFEDD5 100%); border: 1px solid #FDBA74; display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; text-align: left;";
                activeResultEl.appendChild(postDecodeCta);
            }
            if (postDecodeCta) {
                const isOld = typeof res.year === 'number' && (currentYear - res.year) >= 1;
                postDecodeCta.innerHTML = `
                    <div style="flex: 1; min-width: 190px;">
                        <div style="font-size: 0.78rem; font-weight: 800; color: #C2410C; text-transform: uppercase;">
                            ${isOld ? 'Stockyard Age Detected' : 'Next Step Before Delivery'}
                        </div>
                        <div style="font-size: 0.84rem; color: #431407; line-height: 1.4;">
                            ${isOld ? 'Verify yard wear, battery health & repainted panels with a 300+ pt PDI.' : 'Confirm zero transit scratches, paint repaints or ECU faults before registration.'}
                        </div>
                    </div>
                    <a href="/#contact" class="btn btn-primary btn-sm" style="white-space: nowrap; font-size: 0.8rem; padding: 0.5rem 0.95rem;">Book PDI (from ₹999) →</a>
                `;
            }

            const placeholderEl = document.getElementById("res-placeholder-card");

            if (placeholderEl) placeholderEl.style.display = "none";
            if (activeResultEl) {
                activeResultEl.style.display = "flex";
            }
        }

        function showVinError(msg) {
            if (errorAlert) {
                errorAlert.textContent = msg;
                errorAlert.style.display = "block";
            }
        }

        function hideVinError() {
            if (errorAlert) {
                errorAlert.style.display = "none";
                errorAlert.textContent = "";
            }
        }

        renderVinPreview(vinInput.value || "");
    });
})();

/**
 * CARROBAAR Drive - Unified VIN Decoder & WMI Interlock Engine
 * Single source of truth for frontend UI, Node.js tests, and backend Excel validation.
 */

(function () {
    'use strict';

    // Standard ISO 3779 Year Sequence (10th char, index 9): 2010–2034 (skips I, O, Q, U, Z)
    const YEAR_SEQ = 'ABCDEFGHJKLMNPRSTVWXY1234';
    const YEAR_MAP = {};
    for (let i = 0; i < YEAR_SEQ.length; i++) {
        YEAR_MAP[YEAR_SEQ[i]] = 2010 + i;
    }

    const MONTHS = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ];

    // Standard Month Map (A–M, skips I)
    const STANDARD_MONTH_MAP = {
        A: 'January', B: 'February', C: 'March', D: 'April',
        E: 'May', F: 'June', G: 'July', H: 'August',
        J: 'September', K: 'October', L: 'November', M: 'December'
    };

    // Tata Motors Custom Month Map (skips I, L, M, O; uses N=Nov, P=Dec)
    const TATA_MONTH_MAP = {
        A: 'January', B: 'February', C: 'March', D: 'April',
        E: 'May', F: 'June', G: 'July', H: 'August',
        J: 'September', K: 'October', N: 'November', P: 'December'
    };

    // Renault / Nissan Custom Numeric Month Map (1–9, A–C)
    const RENAULT_NISSAN_MONTH_MAP = {
        '1': 'January', '2': 'February', '3': 'March', '4': 'April',
        '5': 'May', '6': 'June', '7': 'July', '8': 'August',
        '9': 'September', A: 'October', B: 'November', C: 'December'
    };

    // Shared WMI prefixes that must prompt user selection in Auto-Detect mode
    const SHARED_WMIS = {
        MEX: ['skoda', 'volkswagen'],
        MBH: ['maruti', 'tata']
    };

    // Single Source of Truth: Modular Brand VIN Rules
    const BRAND_VIN_RULES = {
        hyundai: {
            name: 'Hyundai',
            prefixes: ['MAL'],
            yearIndex: 9,
            monthMode: 'extended_star_required',
            monthMap: STANDARD_MONTH_MAP,
            notes: '10th char is Year (2010–2034). 19th char after "*" (or 18th if separator omitted) is Month (A–M, skips I).'
        },
        kia: {
            name: 'Kia',
            prefixes: ['MZB', 'MZK', 'KNA'],
            yearIndex: 9,
            monthMode: 'extended_star_fallback11',
            monthIndex: 10,
            monthMap: STANDARD_MONTH_MAP,
            notes: '10th char is Year. 19th char after "*" (or 18th without separator) is Month; falls back to 11th char if 17 chars.'
        },
        maruti: {
            name: 'Maruti Suzuki',
            prefixes: ['MA3', 'MBH'],
            yearIndex: 9,
            monthIndex: 10,
            monthMode: 'maruti_extended',
            monthMap: STANDARD_MONTH_MAP,
            notes: 'Standard: 10th Year, 11th Month. Extended (00/11 at chars 10–11): second-to-last is Month, last is Year.'
        },
        tata: {
            name: 'Tata Motors',
            prefixes: ['MAT', 'MBH'],
            yearIndex: 9,
            monthIndex: 11,
            monthMap: TATA_MONTH_MAP,
            notes: '10th char is Year, 12th char is Month (custom map: N=Nov, P=Dec; skips I, L, M, O).'
        },
        mahindra: {
            name: 'Mahindra',
            prefixes: ['MA1', 'MAH'],
            yearIndex: 9,
            monthIndex: 11,
            monthMap: STANDARD_MONTH_MAP,
            notes: '10th char is Year, 11th is Plant Code, 12th is Month (A–M, skips I).'
        },
        honda: {
            name: 'Honda',
            prefixes: ['MAK'],
            yearIndex: 9,
            monthIndex: 8,
            monthMap: STANDARD_MONTH_MAP,
            notes: '10th char is Year, 9th char is Month (A–M, skips I).'
        },
        toyota: {
            name: 'Toyota',
            prefixes: ['MBJ'],
            yearIndex: 9,
            monthMode: 'toyota_tilde_mmyy',
            monthMap: STANDARD_MONTH_MAP,
            notes: '10th char is Year. Use ~MMYY suffix (e.g. ~1226) for Month, otherwise check B-pillar door plate.'
        },
        mg: {
            name: 'MG Motor',
            prefixes: ['MZ7', 'LJ8'],
            yearIndex: 9,
            monthMode: 'extended_star_fallback11',
            monthIndex: 10,
            monthMap: STANDARD_MONTH_MAP,
            notes: '10th char is Year. 19th char after "*" (or 18th without separator) is Month; falls back to 11th char.'
        },
        skoda: {
            name: 'Skoda',
            prefixes: ['MEX', 'TMB'],
            yearIndex: 9,
            monthIndex: 5,
            monthMap: STANDARD_MONTH_MAP,
            notes: '10th char is Year, 6th char is Month (A–M, skips I). MEX is shared with Volkswagen.'
        },
        volkswagen: {
            name: 'Volkswagen',
            prefixes: ['MEX', 'MZA', 'WVW'],
            yearIndex: 9,
            monthIndex: 3,
            monthMap: STANDARD_MONTH_MAP,
            notes: '10th char is Year, 4th char is Month (A–M, skips I). MEX is shared with Skoda.'
        },
        renault: {
            name: 'Renault / Nissan',
            prefixes: ['MEE', 'MDH'],
            yearIndex: 9,
            monthIndex: 10,
            monthMap: RENAULT_NISSAN_MONTH_MAP,
            notes: '10th char is Year, 11th char is Month (numeric: 1=Jan … 9=Sep, A=Oct, B=Nov, C=Dec).'
        },
        nissan: {
            name: 'Renault / Nissan',
            prefixes: ['MEE', 'MDH'],
            yearIndex: 9,
            monthIndex: 10,
            monthMap: RENAULT_NISSAN_MONTH_MAP,
            notes: '10th char is Year, 11th char is Month (numeric: 1=Jan … 9=Sep, A=Oct, B=Nov, C=Dec).'
        },
        // Additional legacy brands supported smoothly
        ford:      { name: 'Ford',      prefixes: ['MAJ', 'MNB', 'MA6'], yearIndex: 10, monthIndex: 11, monthMap: STANDARD_MONTH_MAP, notes: '11th char is Year, 12th char is Month.' },
        fiat:      { name: 'Fiat',      prefixes: ['MCA', 'ZFA'],        yearIndex: 9,  monthIndex: 10, monthMap: STANDARD_MONTH_MAP, notes: '10th char is Year, 11th char is Month.' },
        jeep:      { name: 'Jeep',      prefixes: ['MCA', '3D7', '1C4'], yearIndex: 9,  monthIndex: 10, monthMap: STANDARD_MONTH_MAP, notes: '10th char is Year, 11th char is Month.' },
        citroen:   { name: 'Citroen',   prefixes: ['MBL', 'VR7', 'M3L'], yearIndex: 9,  monthIndex: 10, monthMap: STANDARD_MONTH_MAP, notes: '10th char is Year, 11th char is Month.' },
        chevrolet: { name: 'Chevrolet', prefixes: ['MA6', 'KL1'],        yearIndex: 8,  monthIndex: 6,  monthMap: STANDARD_MONTH_MAP, notes: '9th char is Year, 7th char is Month.' },
        mitsubishi:{ name: 'Mitsubishi',prefixes: ['JMB', 'MMT'],        yearIndex: 9,  monthIndex: 10, monthMap: STANDARD_MONTH_MAP, notes: '10th char is Year, 11th char is Month.' },
        generic:   { name: 'Standard ISO 3779', prefixes: [],            yearIndex: 9,  monthIndex: 10, monthMap: STANDARD_MONTH_MAP, notes: 'Standard ISO 3779 (10th Year, 11th Month).' }
    };

    // Build unique WMI lookup for auto-detection (shared WMIs handled explicitly)
    const UNIQUE_WMI_TO_BRAND = {
        MAL: 'hyundai',
        MZB: 'kia', MZK: 'kia', KNA: 'kia',
        MA3: 'maruti',
        MAT: 'tata',
        MA1: 'mahindra', MAH: 'mahindra',
        MAK: 'honda',
        MBJ: 'toyota',
        MZ7: 'mg', LJ8: 'mg',
        TMB: 'skoda',
        MZA: 'volkswagen', WVW: 'volkswagen',
        MEE: 'renault', MDH: 'nissan',
        MAJ: 'ford', MNB: 'ford',
        ZFA: 'fiat',
        '3D7': 'jeep', '1C4': 'jeep',
        MBL: 'citroen', VR7: 'citroen', M3L: 'citroen',
        KL1: 'chevrolet',
        JMB: 'mitsubishi', MMT: 'mitsubishi'
    };

    function sanitizeVin(raw) {
        return String(raw || '')
            .replace(/[\s\-\.]+/g, '')
            .toUpperCase()
            .replace(/[^A-Z0-9*$~]/g, '');
    }

    function checkIllegalVinChars(cleanVin) {
        const first17 = cleanVin.slice(0, 17);
        if (/[IOQ]/.test(first17)) {
            return {
                valid: false,
                message: 'Invalid character (I, O, Q are never used in VINs). Did you mean 1 or 0?'
            };
        }
        return { valid: true };
    }

    function validateBrandVinInterlock(selectedBrand, rawVin) {
        const cleanVin = sanitizeVin(rawVin);
        const charCheck = checkIllegalVinChars(cleanVin);
        if (!charCheck.valid) {
            return { valid: false, type: 'illegal_char', message: charCheck.message };
        }

        if (cleanVin.length < 3) {
            return { valid: true };
        }

        const wmi = cleanVin.slice(0, 3);

        // Auto-Detect Mode
        if (!selectedBrand || selectedBrand === 'auto') {
            if (SHARED_WMIS[wmi]) {
                const options = SHARED_WMIS[wmi].map(k => BRAND_VIN_RULES[k].name).join(' or ');
                return {
                    valid: false,
                    type: 'shared_wmi',
                    wmi,
                    options: SHARED_WMIS[wmi],
                    message: `Shared WMI (${wmi}): This VIN may belong to ${options}. Please select the brand manually.`
                };
            }
            return { valid: true, detectedBrand: UNIQUE_WMI_TO_BRAND[wmi] || 'generic', wmi };
        }

        if (selectedBrand === 'generic') {
            return { valid: true };
        }

        const rule = BRAND_VIN_RULES[selectedBrand];
        if (!rule || !rule.prefixes.length) {
            return { valid: true };
        }

        if (rule.prefixes.includes(wmi)) {
            return { valid: true, wmi };
        }

        const detectedKey = UNIQUE_WMI_TO_BRAND[wmi];
        if (detectedKey && BRAND_VIN_RULES[detectedKey]) {
            return {
                valid: false,
                type: 'brand_mismatch',
                wmi,
                detectedBrand: detectedKey,
                message: `Brand mismatch: This VIN belongs to ${BRAND_VIN_RULES[detectedKey].name} (${wmi}), but ${rule.name} is selected. Please switch the brand.`
            };
        }
        if (SHARED_WMIS[wmi]) {
            const options = SHARED_WMIS[wmi].map(k => BRAND_VIN_RULES[k].name).join(' or ');
            return {
                valid: false,
                type: 'brand_mismatch',
                wmi,
                message: `Brand mismatch: This VIN (${wmi}) belongs to ${options}, but ${rule.name} is selected. Please switch the brand.`
            };
        }
        return {
            valid: false,
            type: 'unknown_prefix',
            wmi,
            message: `Invalid prefix (${wmi}) for ${rule.name}. Expected: ${rule.prefixes.join(', ')}.`
        };
    }

    function decodeVinCore(selectedBrand, rawVin, referenceDate) {
        const cleanVin = sanitizeVin(rawVin);
        const interlock = validateBrandVinInterlock(selectedBrand, cleanVin);
        if (!interlock.valid) {
            return { ok: false, error: interlock.message, errorType: interlock.type, vin: cleanVin };
        }
        if (cleanVin.length < 17) {
            return {
                ok: false,
                error: `Your VIN currently has ${cleanVin.length} characters. A standard VIN requires at least 17 characters.`,
                errorType: 'length',
                vin: cleanVin
            };
        }

        let brandKey = selectedBrand && selectedBrand !== 'auto'
            ? selectedBrand
            : (UNIQUE_WMI_TO_BRAND[cleanVin.slice(0, 3)] || 'generic');

        const rule = BRAND_VIN_RULES[brandKey] || BRAND_VIN_RULES.generic;
        const map = rule.monthMap || STANDARD_MONTH_MAP;

        let yearPos = rule.yearIndex + 1;
        let monthPos = (typeof rule.monthIndex === 'number') ? (rule.monthIndex + 1) : 11;
        let yearCode = cleanVin[rule.yearIndex] || '';
        let decodedYear = YEAR_MAP[yearCode] || null;
        let monthCode = '';
        let decodedMonth = null;

        if (rule.monthMode === 'extended_star_required') {
            if (cleanVin.length >= 19) {
                monthPos = 19;
                monthCode = cleanVin[18];
                decodedMonth = map[monthCode] || 'Invalid month code';
            } else if (cleanVin.length === 18) {
                monthPos = 18;
                monthCode = cleanVin[17];
                decodedMonth = map[monthCode] || 'Invalid month code';
            } else {
                monthPos = 19;
                monthCode = '—';
                decodedMonth = 'Month code missing (enter 19-char chassis with *)';
            }
        } else if (rule.monthMode === 'extended_star_fallback11') {
            if (cleanVin.length >= 19) {
                monthPos = 19;
                monthCode = cleanVin[18];
                decodedMonth = map[monthCode] || 'Invalid month code';
            } else if (cleanVin.length === 18) {
                monthPos = 18;
                monthCode = cleanVin[17];
                decodedMonth = map[monthCode] || 'Invalid month code';
            } else {
                monthPos = 11;
                monthCode = cleanVin[10] || '';
                decodedMonth = map[monthCode] || 'Month code missing (enter 19-char chassis with *)';
            }
        } else if (rule.monthMode === 'maruti_extended') {
            const pair = cleanVin.slice(9, 11);
            if ((pair === '00' || pair === '11') && cleanVin.length >= 19) {
                const suffixLen = cleanVin.length;
                monthPos = suffixLen - 1;
                yearPos = suffixLen;
                monthCode = cleanVin[suffixLen - 2];
                yearCode = cleanVin[suffixLen - 1];
                decodedMonth = map[monthCode] || 'Invalid month code';
                decodedYear = YEAR_MAP[yearCode] || null;
            } else {
                monthPos = 11;
                yearPos = 10;
                monthCode = cleanVin[10] || '';
                decodedMonth = map[monthCode] || 'Invalid month code';
            }
        } else if (rule.monthMode === 'toyota_tilde_mmyy') {
            const tildeMatch = cleanVin.match(/~(\d{2})(\d{2})$/);
            if (tildeMatch && cleanVin.length >= 21) {
                const mm = parseInt(tildeMatch[1], 10);
                const yy = parseInt(tildeMatch[2], 10);
                monthPos = cleanVin.indexOf('~') + 2;
                monthCode = tildeMatch[1];
                decodedMonth = (mm >= 1 && mm <= 12) ? MONTHS[mm - 1] : 'Invalid month code';
                decodedYear = 2000 + yy;
            } else {
                monthPos = 0;
                monthCode = '—';
                decodedMonth = 'Check B-pillar door plate (MMYY format)';
            }
        } else {
            monthCode = cleanVin[rule.monthIndex] || '';
            decodedMonth = map[monthCode] || 'Invalid / Check Placard';
        }

        // Future Date & Stockyard Age Guard
        const now = referenceDate instanceof Date ? referenceDate : new Date();
        const currentYear = now.getFullYear();
        const currentMonthIdx = now.getMonth(); // 0-based
        const decodedMonthIdx = MONTHS.indexOf(decodedMonth);
        let isFutureDate = false;
        let ageMonths = null;
        let ageWarning = null;

        if (typeof decodedYear === 'number') {
            if (decodedYear > currentYear || (decodedYear === currentYear && decodedMonthIdx > currentMonthIdx)) {
                isFutureDate = true;
                ageWarning = 'Future date detected — verify the 10th/month character for typos or check if this is a model-year code.';
                ageMonths = null;
            } else if (decodedMonthIdx >= 0) {
                ageMonths = Math.max(0, (currentYear - decodedYear) * 12 + (currentMonthIdx - decodedMonthIdx));
            } else {
                ageMonths = Math.max(0, (currentYear - decodedYear) * 12);
            }
        }

        return {
            ok: true,
            vin: cleanVin,
            brandKey,
            brandName: rule.name,
            year: decodedYear || 'Unknown / Check Placard',
            month: decodedMonth || 'Unknown / Check Placard',
            yearPos,
            monthPos,
            yearCode,
            monthCode,
            notes: rule.notes,
            isFutureDate,
            ageMonths,
            ageWarning
        };
    }

    // Export for Node.js tests & backend parity scripts
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            BRAND_VIN_RULES,
            SHARED_WMIS,
            UNIQUE_WMI_TO_BRAND,
            YEAR_SEQ,
            YEAR_MAP,
            STANDARD_MONTH_MAP,
            TATA_MONTH_MAP,
            RENAULT_NISSAN_MONTH_MAP,
            sanitizeVin,
            checkIllegalVinChars,
            validateBrandVinInterlock,
            decodeVinCore
        };
    }

    if (typeof document === 'undefined') return;

    // Frontend DOM Integration
    document.addEventListener('DOMContentLoaded', () => {
        const vinInput = document.getElementById('vin-input');
        const brandSelect = document.getElementById('brand-select');
        const decodeBtn = document.getElementById('btn-decode-vin');
        const resetBtn = document.getElementById('btn-reset-vin');
        const charCount = document.getElementById('vin-char-counter');
        const previewBoxesContainer = document.getElementById('vin-preview-boxes');
        const errorAlert = document.getElementById('vin-error-alert');

        if (!vinInput) return;

        function setDecodeBlocked(blocked, msg) {
            if (decodeBtn) {
                decodeBtn.disabled = blocked;
                decodeBtn.setAttribute('aria-disabled', String(blocked));
                decodeBtn.style.opacity = blocked ? '0.55' : '';
                decodeBtn.style.cursor = blocked ? 'not-allowed' : '';
            }
            if (blocked && msg) {
                showVinError(msg);
                const placeholderEl = document.getElementById('res-placeholder-card');
                const activeResultEl = document.getElementById('res-active-content');
                if (placeholderEl) placeholderEl.style.display = 'flex';
                if (activeResultEl) activeResultEl.style.display = 'none';
            } else if (!blocked) {
                hideVinError();
            }
        }

        function runInterlockCheck(cleanVin) {
            const selectedBrand = brandSelect ? brandSelect.value : 'auto';
            const check = validateBrandVinInterlock(selectedBrand, cleanVin);
            if (!check.valid) {
                setDecodeBlocked(true, check.message);
                return false;
            }
            setDecodeBlocked(false);
            return true;
        }

        vinInput.addEventListener('input', (e) => {
            const val = sanitizeVin(e.target.value);
            e.target.value = val;

            if (charCount) {
                charCount.textContent = `${val.length} / 17+`;
                charCount.classList.toggle('valid-length', val.length >= 17);
            }

            const hint = document.getElementById('brand-autodetect-hint');
            if (brandSelect && brandSelect.value === 'auto' && val.length >= 3) {
                const wmi = val.slice(0, 3);
                if (SHARED_WMIS[wmi]) {
                    if (hint) {
                        const opts = SHARED_WMIS[wmi].map(k => BRAND_VIN_RULES[k].name).join(' / ');
                        hint.textContent = `Shared prefix (${wmi}): Select ${opts}`;
                        hint.style.display = 'block';
                    }
                } else if (UNIQUE_WMI_TO_BRAND[wmi]) {
                    if (hint) {
                        hint.textContent = `Auto-detected: ${BRAND_VIN_RULES[UNIQUE_WMI_TO_BRAND[wmi]].name}`;
                        hint.style.display = 'block';
                    }
                } else if (hint) {
                    hint.style.display = 'none';
                }
            } else if (hint) {
                hint.style.display = 'none';
            }

            renderVinPreview(val);
            runInterlockCheck(val);
        });

        function handleDecodeRequest(e) {
            if (e) e.preventDefault();
            decodeVin(false);
        }

        vinInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') handleDecodeRequest(e);
        });
        if (decodeBtn) decodeBtn.addEventListener('click', handleDecodeRequest);

        if (brandSelect) {
            brandSelect.addEventListener('change', () => {
                const cleanVal = sanitizeVin(vinInput.value);
                renderVinPreview(cleanVal);
                const ok = runInterlockCheck(cleanVal);
                if (ok && cleanVal.length >= 17) decodeVin(false);
            });
        }

        document.querySelectorAll('.vin-sample-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const sampleVin = sanitizeVin(chip.getAttribute('data-vin') || '');
                const sampleBrand = chip.getAttribute('data-brand') || 'auto';
                if (brandSelect && brandSelect.querySelector(`option[value="${sampleBrand}"]`)) {
                    brandSelect.value = sampleBrand;
                }
                vinInput.value = sampleVin;
                if (charCount) {
                    charCount.textContent = `${sampleVin.length} / 17+`;
                    charCount.classList.add('valid-length');
                }
                const hint = document.getElementById('brand-autodetect-hint');
                if (hint) hint.style.display = 'none';
                renderVinPreview(sampleVin);
                if (runInterlockCheck(sampleVin)) decodeVin(false);
            });
        });

        if (resetBtn) resetBtn.addEventListener('click', resetVinForm);

        function initVinDecoderState() {
            const urlParams = new URLSearchParams(window.location.search);
            const paramBrand = urlParams.get('brand');
            const paramVin = sanitizeVin(urlParams.get('vin') || '');
            const defaultBrand = (brandSelect && brandSelect.getAttribute('data-default-brand')) || paramBrand;
            if (brandSelect && defaultBrand && brandSelect.querySelector(`option[value="${defaultBrand}"]`)) {
                brandSelect.value = defaultBrand;
            }

            if (paramVin && paramVin.length >= 17) {
                vinInput.value = paramVin;
                if (charCount) {
                    charCount.textContent = `${paramVin.length} / 17+`;
                    charCount.classList.add('valid-length');
                }
                renderVinPreview(paramVin);
                if (runInterlockCheck(paramVin)) decodeVin(false);
                return;
            }

            const sampleAttr = vinInput.getAttribute('data-sample-vin');
            const initialVin = sanitizeVin(sampleAttr || 'MA3JMTB1SSCC74788');
            if (!vinInput.value) {
                vinInput.value = initialVin;
                if (charCount) {
                    charCount.textContent = `${initialVin.length} / 17+`;
                    charCount.classList.add('valid-length');
                }
                renderVinPreview(initialVin);
                if (runInterlockCheck(initialVin)) decodeVin(true);
            }
        }

        initVinDecoderState();

        function resetVinForm() {
            if (vinInput) vinInput.value = '';
            if (brandSelect) brandSelect.value = 'auto';
            if (charCount) {
                charCount.textContent = '0 / 17+';
                charCount.classList.remove('valid-length');
            }
            setDecodeBlocked(false);
            const placeholderEl = document.getElementById('res-placeholder-card');
            const activeResultEl = document.getElementById('res-active-content');
            if (placeholderEl) placeholderEl.style.display = 'flex';
            if (activeResultEl) activeResultEl.style.display = 'none';
            const hint = document.getElementById('brand-autodetect-hint');
            if (hint) hint.style.display = 'none';
            renderVinPreview('');
        }

        function renderVinPreview(vin) {
            if (!previewBoxesContainer) return;
            previewBoxesContainer.innerHTML = '';

            const selectedBrandKey = (brandSelect && brandSelect.value !== 'auto')
                ? brandSelect.value
                : (UNIQUE_WMI_TO_BRAND[vin.slice(0, 3)] || 'generic');
            const rule = BRAND_VIN_RULES[selectedBrandKey] || BRAND_VIN_RULES.generic;

            let yearPos = rule.yearIndex + 1;
            let monthPos = (typeof rule.monthIndex === 'number') ? (rule.monthIndex + 1) : 19;
            if (rule.monthMode === 'maruti_extended' && (vin.slice(9, 11) === '00' || vin.slice(9, 11) === '11') && vin.length >= 19) {
                monthPos = vin.length - 1;
                yearPos = vin.length;
            }

            const displayLength = Math.max(17, vin.length);
            for (let i = 1; i <= displayLength; i++) {
                const box = document.createElement('div');
                box.className = 'vin-preview-box';
                box.textContent = vin[i - 1] || '';

                if (i === yearPos) {
                    box.classList.add('box-year');
                    box.title = `Position ${i}: Year Code`;
                } else if (i === monthPos) {
                    box.classList.add('box-month');
                    box.title = `Position ${i}: Month Code`;
                }

                const label = document.createElement('span');
                label.className = 'box-index-label';
                label.textContent = i;
                box.appendChild(label);
                previewBoxesContainer.appendChild(box);
            }
        }

        function decodeVin(isPreview = false) {
            const vin = sanitizeVin(vinInput.value);
            vinInput.value = vin;

            if (!vin) {
                showVinError('Please enter your 17-digit (or extended 19-digit) Vehicle Identification Number (VIN).');
                return;
            }

            const selectedBrand = brandSelect ? brandSelect.value : 'auto';
            const result = decodeVinCore(selectedBrand, vin);
            if (!result.ok) {
                setDecodeBlocked(true, result.error);
                return;
            }
            setDecodeBlocked(false);
            displayVinResults({ ...result, isPreview });
        }

        function displayVinResults(res) {
            const vinCodeEl = document.getElementById('res-vin-code');
            if (!vinCodeEl) return;

            vinCodeEl.textContent = res.vin;
            document.getElementById('res-brand-name').textContent = res.brandName;
            document.getElementById('res-prod-month').textContent = res.month;
            document.getElementById('res-prod-year').textContent = res.year;
            document.getElementById('res-year-pos-info').textContent = `Position ${res.yearPos} (Code: '${res.yearCode}')`;
            document.getElementById('res-month-pos-info').textContent = res.monthPos
                ? `Position ${res.monthPos} (Code: '${res.monthCode}')`
                : 'Check B-pillar door plate';
            document.getElementById('res-brand-notes').textContent = res.notes || 'Standard decoding rules applied.';

            let previewBadge = document.getElementById('res-preview-pill');
            if (res.isPreview) {
                if (!previewBadge) {
                    previewBadge = document.createElement('span');
                    previewBadge.id = 'res-preview-pill';
                    previewBadge.style.cssText = 'display: inline-block; font-size: 0.72rem; font-weight: 800; color: #7E22CE; background: #F3E8FF; border: 1px solid #C084FC; padding: 2px 8px; border-radius: 6px; margin-left: 8px; vertical-align: middle;';
                    previewBadge.textContent = 'SAMPLE PREVIEW';
                    vinCodeEl.parentNode.appendChild(previewBadge);
                } else {
                    previewBadge.style.display = 'inline-block';
                }
            } else if (previewBadge) {
                previewBadge.style.display = 'none';
            }

            // Future-date & Stockyard Age Guard (never shows negative age)
            const freshnessBadge = document.getElementById('res-freshness-badge');
            if (freshnessBadge) {
                if (res.isFutureDate) {
                    freshnessBadge.className = 'freshness-badge moderate-stock';
                    freshnessBadge.textContent = res.ageWarning;
                } else if (typeof res.ageMonths === 'number') {
                    if (res.ageMonths <= 3) {
                        freshnessBadge.className = 'freshness-badge fresh-stock';
                        freshnessBadge.textContent = `Fresh Factory Stock (~${res.ageMonths} months old)`;
                    } else if (res.ageMonths <= 8) {
                        freshnessBadge.className = 'freshness-badge moderate-stock';
                        freshnessBadge.textContent = `Moderate Stock (~${res.ageMonths} months old)`;
                    } else {
                        freshnessBadge.className = 'freshness-badge old-stock';
                        freshnessBadge.textContent = `Older Stock (~${res.ageMonths} months old — Thorough PDI Advised)`;
                    }
                } else {
                    freshnessBadge.className = 'freshness-badge neutral-stock';
                    freshnessBadge.textContent = 'Verify exact tag in engine bay';
                }
            }

            const activeResultEl = document.getElementById('res-active-content');
            let postDecodeCta = document.getElementById('res-pdi-cta-box');
            if (activeResultEl && !postDecodeCta) {
                postDecodeCta = document.createElement('div');
                postDecodeCta.id = 'res-pdi-cta-box';
                postDecodeCta.style.cssText = 'margin-top: 1rem; padding: 0.9rem 1rem; border-radius: 12px; background: linear-gradient(135deg, #FFF7ED 0%, #FFEDD5 100%); border: 1px solid #FDBA74; display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; text-align: left;';
                activeResultEl.appendChild(postDecodeCta);
            }
            if (postDecodeCta) {
                const isOld = !res.isFutureDate && typeof res.ageMonths === 'number' && res.ageMonths >= 6;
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

            const placeholderEl = document.getElementById('res-placeholder-card');
            if (placeholderEl) placeholderEl.style.display = 'none';
            if (activeResultEl) activeResultEl.style.display = 'flex';
        }

        function showVinError(msg) {
            if (errorAlert) {
                errorAlert.textContent = msg;
                errorAlert.style.display = 'block';
            }
        }

        function hideVinError() {
            if (errorAlert) {
                errorAlert.style.display = 'none';
                errorAlert.textContent = '';
            }
        }

        renderVinPreview(vinInput.value || '');
    });
})();

import React from 'react';

interface IconProps extends React.SVGProps<SVGSVGElement> {
  className?: string;
}

// 1. الجامعات (مبنى الجامعة العريق بالأعمدة + حافلة السفر الأنيقة في المقدمة)
export function UniversityBusIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="uniBg" x1="60" y1="10" x2="60" y2="110" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F1F5F9" />
          <stop offset="1" stopColor="#E2E8F0" />
        </linearGradient>
        <linearGradient id="navyGrad" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0B1E36" />
        </linearGradient>
        <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id="busGlass" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#38BDF8" stopOpacity="0.8" />
          <stop offset="1" stopColor="#0284C7" stopOpacity="0.9" />
        </linearGradient>
        <filter id="softShadow" x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.12" />
        </filter>
      </defs>

      {/* University Building */}
      <g filter="url(#softShadow)">
        {/* Base steps */}
        <rect x="18" y="76" width="76" height="5" rx="1.5" fill="#334155" />
        <rect x="22" y="72" width="68" height="4" rx="1" fill="#475569" />
        
        {/* Main Wall */}
        <rect x="26" y="44" width="60" height="28" fill="#1E293B" />
        
        {/* Columns */}
        <rect x="30" y="46" width="6" height="26" rx="1" fill="#E2E8F0" />
        <rect x="42" y="46" width="6" height="26" rx="1" fill="#E2E8F0" />
        <rect x="54" y="46" width="6" height="26" rx="1" fill="#E2E8F0" />
        <rect x="66" y="46" width="6" height="26" rx="1" fill="#E2E8F0" />
        <rect x="76" y="46" width="6" height="26" rx="1" fill="#E2E8F0" />

        {/* Architrave / Frieze */}
        <rect x="24" y="40" width="64" height="4" fill="#334155" />

        {/* Triangular Pediment */}
        <polygon points="56,22 18,40 94,40" fill="url(#navyGrad)" />
        {/* Pediment Golden Emblem */}
        <circle cx="56" cy="33" r="3.5" fill="url(#goldGrad)" />

        {/* Top Flagpole & Flag */}
        <line x1="56" y1="22" x2="56" y2="14" stroke="#475569" strokeWidth="1.5" strokeLinecap="round" />
        <polygon points="56,15 63,17.5 56,20" fill="url(#goldGrad)" />
      </g>

      {/* Modern Travel Bus in Foreground */}
      <g filter="url(#softShadow)">
        {/* Bus Shadow */}
        <ellipse cx="68" cy="98" rx="36" ry="4" fill="#0F172A" fillOpacity="0.2" />

        {/* Bus Main Body */}
        <path
          d="M32 78 C32 74 36 68 44 67 L88 67 C95 67 101 71 102 77 L103 89 C103 91 101 93 98 93 L36 93 C33 93 32 91 32 88 Z"
          fill="url(#navyGrad)"
        />

        {/* Bus Upper Trim & Aerodynamic Roof */}
        <path
          d="M36 71 C38 69 43 68 47 68 L88 68 C94 68 98 71 100 75 L36 75 Z"
          fill="#334155"
        />

        {/* Side Passenger Windows */}
        <rect x="48" y="72" width="10" height="7" rx="1.5" fill="url(#busGlass)" />
        <rect x="61" y="72" width="10" height="7" rx="1.5" fill="url(#busGlass)" />
        <rect x="74" y="72" width="10" height="7" rx="1.5" fill="url(#busGlass)" />

        {/* Front Panoramic Windshield */}
        <path
          d="M87 72 L98 73 C100 76 100 79 99 81 L87 81 Z"
          fill="url(#busGlass)"
        />

        {/* Golden Speed Line Decor */}
        <path d="M34 83 L96 83 L100 85 L35 85 Z" fill="url(#goldGrad)" />

        {/* Front Headlight */}
        <circle cx="100" cy="88" r="2" fill="#FDE047" />

        {/* Wheels */}
        <circle cx="48" cy="93" r="6" fill="#0B132B" />
        <circle cx="48" cy="93" r="3.2" fill="#CBD5E1" />
        <circle cx="48" cy="93" r="1.5" fill="#0B132B" />

        <circle cx="86" cy="93" r="6" fill="#0B132B" />
        <circle cx="86" cy="93" r="3.2" fill="#CBD5E1" />
        <circle cx="86" cy="93" r="1.5" fill="#0B132B" />
      </g>
    </svg>
  );
}

// 2. الرحلات والمشاوير (مسار الطريق + نقاط الموقع الذهبية والكحلية + حافلة سريعة)
export function TripsRoutesIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="routeNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id="routeGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id="busGlass2" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#38BDF8" />
          <stop offset="1" stopColor="#0369A1" />
        </linearGradient>
        <filter id="routeShadow" x="-10%" y="-10%" width="125%" height="130%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#0F172A" floodOpacity="0.15" />
        </filter>
      </defs>

      {/* Background Soft Route Cloud */}
      <path
        d="M28 42 C40 32 80 30 96 46 C105 56 100 78 84 84 C68 90 40 86 28 76 C18 66 18 50 28 42 Z"
        fill="#F1F5F9"
        fillOpacity="0.8"
      />

      {/* S-Curved Highway / Route */}
      <path
        d="M20 78 C34 78 35 48 55 48 C75 48 78 68 98 68"
        stroke="#1E293B"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
      {/* Route Dotted Centerline */}
      <path
        d="M22 78 C35 78 36 48 55 48 C74 48 77 68 96 68"
        stroke="#F8FAFC"
        strokeWidth="1.5"
        strokeDasharray="3 3"
        fill="none"
      />

      {/* Large Start Pin (Navy) */}
      <g filter="url(#routeShadow)">
        <path
          d="M26 22 C19.5 22 14 27.5 14 34 C14 43 26 53 26 53 C26 53 38 43 38 34 C38 27.5 32.5 22 26 22 Z"
          fill="url(#routeNavy)"
        />
        <circle cx="26" cy="33" r="4.5" fill="#FFFFFF" />
      </g>

      {/* Destination Pin (Gold) */}
      <g filter="url(#routeShadow)">
        <path
          d="M94 36 C89 36 85 40 85 45 C85 52 94 60 94 60 C94 60 103 52 103 45 C103 40 99 36 94 36 Z"
          fill="url(#routeGold)"
        />
        <circle cx="94" cy="44" r="3.2" fill="#FFFFFF" />
      </g>

      {/* Route Milestones / Dots */}
      <circle cx="28" cy="78" r="3.5" fill="url(#routeGold)" />
      <circle cx="48" cy="54" r="3" fill="url(#routeGold)" />

      {/* Bus travelling on the road */}
      <g filter="url(#routeShadow)">
        <ellipse cx="68" cy="88" rx="22" ry="3.5" fill="#0F172A" fillOpacity="0.2" />

        {/* Bus Body */}
        <path
          d="M48 70 C48 67 52 64 57 64 L82 64 C87 64 91 67 92 71 L93 80 C93 82 91 84 88 84 L51 84 C49 84 48 82 48 80 Z"
          fill="url(#routeNavy)"
        />
        {/* Bus Windows */}
        <rect x="58" y="67" width="7" height="5" rx="1" fill="url(#busGlass2)" />
        <rect x="67" y="67" width="7" height="5" rx="1" fill="url(#busGlass2)" />
        <path d="M76 67 L88 68 C89 70 89 72 88 74 L76 74 Z" fill="url(#busGlass2)" />

        {/* Gold stripe */}
        <line x1="50" y1="77" x2="88" y2="77" stroke="#F59E0B" strokeWidth="1.5" />

        {/* Headlight */}
        <circle cx="90" cy="80" r="1.5" fill="#FDE047" />

        {/* Wheels */}
        <circle cx="58" cy="84" r="4" fill="#0F172A" />
        <circle cx="58" cy="84" r="2" fill="#CBD5E1" />
        <circle cx="80" cy="84" r="4" fill="#0F172A" />
        <circle cx="80" cy="84" r="2" fill="#CBD5E1" />
      </g>
    </svg>
  );
}

// 3. الصيانة (واجهة الأتوبيس + مفتاح الصيانة الكحلي + الترس الذهبي)
export function MaintenanceBusIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="mNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0B1A2F" />
        </linearGradient>
        <linearGradient id="mGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id="windshield" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#1E293B" />
          <stop offset="0.6" stopColor="#38BDF8" stopOpacity="0.8" />
          <stop offset="1" stopColor="#0284C7" />
        </linearGradient>
        <filter id="mShadow" x="-10%" y="-10%" width="125%" height="130%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.16" />
        </filter>
      </defs>

      {/* Bus Front Face */}
      <g filter="url(#mShadow)">
        {/* Bus Shadow */}
        <ellipse cx="50" cy="94" rx="28" ry="4" fill="#0F172A" fillOpacity="0.2" />

        {/* Bus Exterior Frame */}
        <path
          d="M26 32 C26 25 34 22 50 22 C66 22 74 25 74 32 L75 80 C75 85 71 88 66 88 L34 88 C29 88 25 85 25 80 Z"
          fill="#F8FAFC"
          stroke="#0F2B48"
          strokeWidth="3.5"
        />

        {/* Mirrors */}
        <rect x="18" y="38" width="5" height="12" rx="2" fill="#0F2B48" />
        <line x1="23" y1="42" x2="26" y2="44" stroke="#0F2B48" strokeWidth="2.5" />
        <rect x="77" y="38" width="5" height="12" rx="2" fill="#0F2B48" />
        <line x1="77" y1="42" x2="74" y2="44" stroke="#0F2B48" strokeWidth="2.5" />

        {/* Upper Destination Sign / Tint */}
        <rect x="34" y="27" width="32" height="5" rx="1.5" fill="#0F172A" />

        {/* Panoramic Windshield */}
        <path
          d="M29 36 L71 36 C72 36 73 37 73 39 L71 62 C71 64 69 65 67 65 L33 65 C31 65 29 64 29 62 L27 39 C27 37 28 36 29 36 Z"
          fill="url(#windshield)"
        />

        {/* Windshield Wiper */}
        <line x1="50" y1="62" x2="62" y2="52" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />

        {/* Grille / Bumper Area */}
        <rect x="36" y="74" width="28" height="6" rx="2" fill="#1E293B" />
        <line x1="40" y1="77" x2="60" y2="77" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />

        {/* Headlights */}
        <path d="M28 72 Q31 71 33 74 L30 76 Z" fill="#FDE047" stroke="#0F2B48" strokeWidth="1" />
        <path d="M72 72 Q69 71 67 74 L70 76 Z" fill="#FDE047" stroke="#0F2B48" strokeWidth="1" />

        {/* Wheels */}
        <rect x="25" y="86" width="7" height="6" rx="2" fill="#0F172A" />
        <rect x="68" y="86" width="7" height="6" rx="2" fill="#0F172A" />
      </g>

      {/* Golden Gear in Background of Tool */}
      <g filter="url(#mShadow)">
        <path
          d="M86 64 L89 64 L90 67 L93 68 L95 66 L97 68 L96 71 L98 73 L101 73 L101 76 L98 77 L97 80 L99 82 L97 84 L94 83 L92 85 L92 88 L89 88 L88 85 L85 84 L83 86 L81 84 L83 81 L82 78 L79 78 L79 75 L82 74 L83 71 L81 69 L83 67 L86 68 Z"
          fill="url(#mGold)"
        />
        <circle cx="90" cy="76" r="4.5" fill="#FFFFFF" />
      </g>

      {/* Slanted Heavy Wrench */}
      <g filter="url(#mShadow)">
        <g transform="rotate(-38 72 74)">
          {/* Wrench Handle */}
          <rect x="68" y="46" width="9" height="38" rx="4.5" fill="url(#mNavy)" />
          {/* Accent Line on Handle */}
          <line x1="72.5" y1="55" x2="72.5" y2="76" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />
          
          {/* Top Wrench Head */}
          <path
            d="M65 44 C63 41 63 36 67 33 C71 30 76 30 80 33 C84 36 84 41 82 44 L78 41 C76 39 71 39 69 41 Z"
            fill="url(#mNavy)"
          />

          {/* Bottom Ring Head */}
          <circle cx="72.5" cy="83" r="6" fill="url(#mNavy)" />
          <circle cx="72.5" cy="83" r="2.8" fill="#F8FAFC" />
        </g>
      </g>
    </svg>
  );
}

// 4. مصاريف السائقين (فاتورة الحسابات + عجلة القيادة + محفظة السائق + عملة ذهبية)
export function DriverExpensesIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="deNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0B1A2F" />
        </linearGradient>
        <linearGradient id="deGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <filter id="deShadow" x="-10%" y="-10%" width="125%" height="130%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
        </filter>
      </defs>

      {/* Steering Wheel in Background */}
      <g filter="url(#deShadow)">
        <circle cx="82" cy="40" r="18" stroke="#1E293B" strokeWidth="4.5" fill="none" />
        <circle cx="82" cy="40" r="5" fill="#1E293B" />
        <line x1="82" y1="22" x2="82" y2="35" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
        <line x1="66" y1="46" x2="78" y2="42" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
        <line x1="98" y1="46" x2="86" y2="42" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
      </g>

      {/* Receipt Paper */}
      <g filter="url(#deShadow)">
        <path
          d="M24 24 L56 24 C57 24 58 25 58 26 L58 74 L54 71 L50 74 L46 71 L42 74 L38 71 L34 74 L30 71 L26 74 L22 71 L22 26 C22 25 23 24 24 24 Z"
          fill="#FFFFFF"
          stroke="#CBD5E1"
          strokeWidth="1.5"
        />
        {/* Receipt lines */}
        <line x1="28" y1="34" x2="52" y2="34" stroke="#1E293B" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="28" y1="41" x2="48" y2="41" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
        <line x1="28" y1="47" x2="44" y2="47" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
        <line x1="28" y1="53" x2="50" y2="53" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
        <line x1="28" y1="62" x2="40" y2="62" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" />
      </g>

      {/* Driver Leather Wallet */}
      <g filter="url(#deShadow)">
        <rect x="52" y="58" width="46" height="34" rx="6" fill="url(#deNavy)" />
        {/* Wallet Flap / Trim */}
        <path d="M52 64 H98" stroke="#334155" strokeWidth="1.5" />
        {/* Golden Clasp */}
        <path d="M84 70 H98 V80 H84 C81.5 80 79.5 78 79.5 75 C79.5 72 81.5 70 84 70 Z" fill="url(#deNavy)" stroke="#334155" strokeWidth="1" />
        <circle cx="85" cy="75" r="2.2" fill="url(#deGold)" />
      </g>

      {/* Golden Coin in Foreground */}
      <g filter="url(#deShadow)">
        <circle cx="34" cy="80" r="12" fill="url(#deGold)" stroke="#B45309" strokeWidth="1" />
        <circle cx="34" cy="80" r="9.5" stroke="#FDE68A" strokeWidth="1" strokeDasharray="2 2" fill="none" />
        <text
          x="34"
          y="85"
          textAnchor="middle"
          fontSize="11"
          fontWeight="900"
          fill="#78350F"
          fontFamily="monospace"
        >
          $
        </text>
      </g>
    </svg>
  );
}

// 5. المحفظة (محفظة جلدية كحلية فاخرة + بطاقة بنكية بارزة + عملات ذهبية)
export function WalletCardsIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="wNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0B1A2F" />
        </linearGradient>
        <linearGradient id="wGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#FBBF24" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id="wCard" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#334155" />
          <stop offset="1" stopColor="#0F172A" />
        </linearGradient>
        <filter id="wShadow" x="-10%" y="-10%" width="125%" height="130%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.16" />
        </filter>
      </defs>

      {/* Credit Card emerging from wallet */}
      <g filter="url(#wShadow)">
        <rect
          x="34"
          y="28"
          width="48"
          height="32"
          rx="4"
          fill="url(#wCard)"
          transform="rotate(-8 34 28)"
        />
        {/* Card Gold Chip */}
        <rect
          x="44"
          y="35"
          width="8"
          height="6"
          rx="1"
          fill="url(#wGold)"
          transform="rotate(-8 44 35)"
        />
        {/* Card Magnetic Stripe or Emboss */}
        <line x1="36" y1="48" x2="68" y2="44" stroke="#64748B" strokeWidth="2" strokeDasharray="3 2" />
      </g>

      {/* Main Luxury Navy Wallet */}
      <g filter="url(#wShadow)">
        {/* Wallet Body */}
        <rect x="22" y="48" width="76" height="48" rx="8" fill="url(#wNavy)" />

        {/* Stitching effect around edge */}
        <rect
          x="25"
          y="51"
          width="70"
          height="42"
          rx="6"
          fill="none"
          stroke="#38BDF8"
          strokeOpacity="0.25"
          strokeWidth="1"
          strokeDasharray="3 2"
        />

        {/* Horizontal Seam */}
        <line x1="22" y1="60" x2="98" y2="60" stroke="#0B132B" strokeWidth="1.5" />

        {/* Wallet Center Strap / Lock */}
        <path
          d="M74 65 H98 V79 H74 C70.5 79 68 76.5 68 72 C68 67.5 70.5 65 74 65 Z"
          fill="#0B1E36"
          stroke="#1E3A5F"
          strokeWidth="1.5"
        />
        {/* Gold Clasp Button */}
        <circle cx="75" cy="72" r="3.2" fill="url(#wGold)" />
        <circle cx="75" cy="72" r="1.5" fill="#78350F" />
      </g>

      {/* Shiny Gold Coin at bottom left */}
      <g filter="url(#wShadow)">
        <circle cx="28" cy="84" r="13" fill="url(#wGold)" stroke="#B45309" strokeWidth="1" />
        <circle cx="28" cy="84" r="10.5" stroke="#FEF08A" strokeWidth="1" strokeDasharray="2 2" fill="none" />
        <text
          x="28"
          y="90"
          textAnchor="middle"
          fontSize="13"
          fontWeight="900"
          fill="#78350F"
          fontFamily="monospace"
        >
          $
        </text>
      </g>
    </svg>
  );
}

// 6. الحسابات الأسبوعية (التقويم المكتبي + الآلة الحاسبة الذكية وعلامة الصح)
export function WeeklySettlementsIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="wsNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id="wsGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
        <filter id="wsShadow" x="-10%" y="-10%" width="125%" height="130%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
        </filter>
      </defs>

      {/* Desk Calendar */}
      <g filter="url(#wsShadow)">
        {/* Calendar Body */}
        <rect x="20" y="28" width="62" height="56" rx="8" fill="#FFFFFF" stroke="#0F2B48" strokeWidth="3" />
        
        {/* Header Bar */}
        <path d="M22 36 C22 31 26 29 31 29 H71 C76 29 80 31 80 36 V42 H22 Z" fill="url(#wsNavy)" />

        {/* Ring Bindings */}
        <rect x="32" y="22" width="5" height="12" rx="2.5" fill="#64748B" />
        <rect x="52" y="22" width="5" height="12" rx="2.5" fill="#64748B" />
        <rect x="68" y="22" width="5" height="12" rx="2.5" fill="#64748B" />

        {/* Calendar Grid Matrix */}
        <circle cx="34" cy="52" r="3" fill="#E2E8F0" />
        <circle cx="48" cy="52" r="3" fill="#E2E8F0" />
        <circle cx="62" cy="52" r="3" fill="#E2E8F0" />

        {/* Highlighted Gold Settled Day Box */}
        <rect x="30" y="62" width="12" height="11" rx="2.5" fill="url(#wsGold)" />
        <path d="M33 67.5 L36 70.5 L40 65" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

        <circle cx="52" cy="67.5" r="3" fill="#CBD5E1" />
        <circle cx="66" cy="67.5" r="3" fill="#CBD5E1" />
      </g>

      {/* Digital Calculator in Foreground */}
      <g filter="url(#wsShadow)">
        {/* Calculator Body */}
        <rect x="62" y="52" width="38" height="48" rx="7" fill="url(#wsNavy)" stroke="#334155" strokeWidth="1.5" />

        {/* LCD Screen */}
        <rect x="68" y="58" width="26" height="10" rx="2.5" fill="#0B132B" />
        <text
          x="90"
          y="66"
          textAnchor="end"
          fontSize="7"
          fontWeight="bold"
          fill="#38BDF8"
          fontFamily="monospace"
        >
          9,450
        </text>

        {/* Keypad Buttons */}
        <rect x="68" y="73" width="6" height="5" rx="1" fill="#475569" />
        <rect x="78" y="73" width="6" height="5" rx="1" fill="#475569" />
        <rect x="88" y="73" width="6" height="5" rx="1" fill="#475569" />

        <rect x="68" y="82" width="6" height="5" rx="1" fill="#475569" />
        <rect x="78" y="82" width="6" height="5" rx="1" fill="#475569" />
        <rect x="88" y="82" width="6" height="5" rx="1" fill="url(#wsGold)" />
      </g>

      {/* Settled Golden Check Badge */}
      <g filter="url(#wsShadow)">
        <circle cx="98" cy="88" r="9" fill="url(#wsGold)" stroke="#B45309" strokeWidth="1" />
        <path d="M94 88 L97 91 L103 85" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

// 7. الفنادق (فندق 5 نجوم فاخر بالأشجار والشرفة والوسم الذهبي)
export function HotelsBuildingIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="hNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0B1A2F" />
        </linearGradient>
        <linearGradient id="hGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
        <filter id="hShadow" x="-10%" y="-10%" width="125%" height="130%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
        </filter>
      </defs>

      {/* Palm Trees in Background */}
      {/* Left Palm */}
      <path d="M22 82 Q25 65 29 60" stroke="#0F2B48" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M29 60 Q22 55 17 62" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />
      <path d="M29 60 Q30 50 25 48" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />
      <path d="M29 60 Q36 56 38 62" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />

      {/* Right Palm */}
      <path d="M98 82 Q95 65 91 60" stroke="#0F2B48" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M91 60 Q98 55 103 62" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />
      <path d="M91 60 Q90 50 95 48" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />
      <path d="M91 60 Q84 56 82 62" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />

      {/* Hotel Building */}
      <g filter="url(#hShadow)">
        {/* Ground Floor Base */}
        <rect x="24" y="86" width="72" height="4" rx="1" fill="#334155" />

        {/* Side Wings */}
        <rect x="28" y="52" width="16" height="34" rx="2" fill="#E2E8F0" stroke="#0F2B48" strokeWidth="2" />
        <rect x="76" y="52" width="16" height="34" rx="2" fill="#E2E8F0" stroke="#0F2B48" strokeWidth="2" />

        {/* Wing Windows */}
        <rect x="33" y="58" width="6" height="6" rx="1" fill="#1E3A5F" />
        <rect x="33" y="68" width="6" height="6" rx="1" fill="#1E3A5F" />
        <rect x="81" y="58" width="6" height="6" rx="1" fill="#1E3A5F" />
        <rect x="81" y="68" width="6" height="6" rx="1" fill="#1E3A5F" />

        {/* Main Central Tower */}
        <rect x="42" y="38" width="36" height="48" rx="2" fill="#FFFFFF" stroke="#0F2B48" strokeWidth="2.5" />

        {/* Windows on Central Tower */}
        <rect x="48" y="44" width="6" height="6" rx="1" fill="#1E3A5F" />
        <rect x="57" y="44" width="6" height="6" rx="1" fill="#1E3A5F" />
        <rect x="66" y="44" width="6" height="6" rx="1" fill="#1E3A5F" />

        <rect x="48" y="55" width="6" height="6" rx="1" fill="#1E3A5F" />
        <rect x="57" y="55" width="6" height="6" rx="1" fill="#1E3A5F" />
        <rect x="66" y="55" width="6" height="6" rx="1" fill="#1E3A5F" />

        {/* Grand Entrance Canopy */}
        <path d="M47 70 L73 70 L76 75 L44 75 Z" fill="url(#hNavy)" />
        {/* Revolving / Entrance Glass Door */}
        <rect x="52" y="75" width="16" height="11" rx="1" fill="#0B1A2F" />
        <line x1="60" y1="75" x2="60" y2="86" stroke="#F59E0B" strokeWidth="1.5" />
      </g>

      {/* 5 Golden Stars Header Banner */}
      <g filter="url(#hShadow)">
        <rect x="44" y="28" width="32" height="9" rx="3" fill="url(#hNavy)" />
        {/* 5 Stars */}
        <polygon points="48,32.5 49,34 51,34 49.5,35 50,36.5 48,35.5 46,36.5 46.5,35 45,34 47,34" fill="url(#hGold)" />
        <polygon points="53,32.5 54,34 56,34 54.5,35 55,36.5 53,35.5 51,36.5 51.5,35 50,34 52,34" fill="url(#hGold)" />
        <polygon points="60,31.5 61,33 63,33 61.5,34 62,35.5 60,34.5 58,35.5 58.5,34 57,33 59,33" fill="url(#hGold)" />
        <polygon points="67,32.5 68,34 70,34 68.5,35 69,36.5 67,35.5 65,36.5 65.5,35 64,34 66,34" fill="url(#hGold)" />
        <polygon points="72,32.5 73,34 75,34 73.5,35 74,36.5 72,35.5 70,36.5 70.5,35 69,34 71,34" fill="url(#hGold)" />
      </g>

      {/* Golden Hospitality / Bed Badge in Foreground */}
      <g filter="url(#hShadow)">
        <circle cx="88" cy="85" r="11" fill="url(#hGold)" stroke="#B45309" strokeWidth="1" />
        {/* Bed Icon */}
        <rect x="81" y="84" width="14" height="4" rx="1" fill="#FFFFFF" />
        <rect x="81" y="80" width="4" height="4" rx="1" fill="#FFFFFF" />
        <rect x="82" y="88" width="2" height="2" fill="#FFFFFF" />
        <rect x="93" y="88" width="2" height="2" fill="#FFFFFF" />
      </g>
    </svg>
  );
}

export function SystemReportsIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="repNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0B1A2F" />
        </linearGradient>
        <linearGradient id="repGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <filter id="repShadow" x="-10%" y="-10%" width="125%" height="130%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
        </filter>
      </defs>

      {/* Stacked Under Sheets */}
      <rect
        x="24"
        y="26"
        width="54"
        height="68"
        rx="6"
        fill="#1E293B"
        transform="rotate(-5 24 26)"
      />
      <rect
        x="28"
        y="24"
        width="54"
        height="68"
        rx="6"
        fill="#475569"
        transform="rotate(-2 28 24)"
      />

      {/* Main Front White Report Document */}
      <g filter="url(#repShadow)">
        <rect x="32" y="22" width="56" height="72" rx="6" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />

        {/* Top Header Lines */}
        <line x1="40" y1="32" x2="62" y2="32" stroke="#0F2B48" strokeWidth="3" strokeLinecap="round" />
        <line x1="40" y1="38" x2="52" y2="38" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />

        {/* Bar Chart Section */}
        <rect x="42" y="58" width="5" height="12" rx="1.5" fill="#94A3B8" />
        <rect x="50" y="50" width="5" height="20" rx="1.5" fill="url(#repNavy)" />
        <rect x="58" y="44" width="5" height="26" rx="1.5" fill="url(#repNavy)" />
        <rect x="66" y="54" width="5" height="16" rx="1.5" fill="url(#repGold)" />
        <line x1="39" y1="71" x2="74" y2="71" stroke="#E2E8F0" strokeWidth="1.5" />

        {/* Circular Pie Chart */}
        <g transform="translate(48, 80)">
          <circle cx="0" cy="0" r="7" fill="url(#repNavy)" />
          {/* Slice in Gold */}
          <path d="M0 0 L0 -7 A7 7 0 0 1 6 3 Z" fill="url(#repGold)" />
        </g>
      </g>

      {/* Analytics Magnifying Glass */}
      <g filter="url(#repShadow)">
        {/* Handle */}
        <line
          x1="86"
          y1="82"
          x2="102"
          y2="98"
          stroke="#0F2B48"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <line
          x1="87"
          y1="83"
          x2="99"
          y2="95"
          stroke="url(#repGold)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Glass Rim */}
        <circle cx="78" cy="74" r="14" fill="#FFFFFF" fillOpacity="0.3" stroke="url(#repGold)" strokeWidth="3.5" />
        <circle cx="78" cy="74" r="11" stroke="#0F2B48" strokeWidth="1.5" fill="none" />
        {/* Lens Light Reflection Glare */}
        <path d="M72 68 Q75 66 79 66" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

// 9. حساب البنزينة (محطة الوقود وطلمبة السولار والبنزين مع شاشة العداد والخرطوم)
export function FuelStationGasIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="gasNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0B1E36" />
        </linearGradient>
        <linearGradient id="gasGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id="gasCanopy" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#0F2B48" />
          <stop offset="1" stopColor="#08182B" />
        </linearGradient>
        <linearGradient id="gasScreen" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#064E3B" />
          <stop offset="1" stopColor="#022C22" />
        </linearGradient>
        <filter id="gasShadow" x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
        </filter>
      </defs>

      {/* Gas Station Roof Canopy in Background */}
      <g filter="url(#gasShadow)">
        {/* Canopy Top */}
        <path d="M16 26 L104 26 L98 34 L22 34 Z" fill="url(#gasCanopy)" />
        <rect x="20" y="32" width="80" height="2.5" fill="url(#gasGold)" />
        {/* Support Pillar */}
        <rect x="25" y="34" width="6" height="58" fill="#334155" />
      </g>

      {/* Main Fuel Dispenser Pump */}
      <g filter="url(#gasShadow)">
        {/* Concrete island base */}
        <rect x="36" y="90" width="56" height="8" rx="3" fill="#334155" />
        <rect x="40" y="88" width="48" height="3" fill="#64748B" />

        {/* Pump Body */}
        <rect x="44" y="36" width="38" height="54" rx="4" fill="url(#gasNavy)" stroke="#0F2B48" strokeWidth="1" />

        {/* Golden Crown / Brand Strip */}
        <path d="M44 40 Q63 35 82 40 L82 44 L44 44 Z" fill="url(#gasGold)" />

        {/* Digital Price & Liters Display Screen */}
        <rect x="50" y="47" width="26" height="15" rx="2" fill="url(#gasScreen)" stroke="#10B981" strokeWidth="0.8" />
        {/* Digital numbers simulation */}
        <rect x="53" y="50" width="10" height="2" fill="#34D399" />
        <rect x="53" y="54" width="14" height="2" fill="#6EE7B7" />
        <rect x="53" y="58" width="8" height="1.5" fill="#A7F3D0" />

        {/* Fuel nozzle holster dock */}
        <rect x="40" y="52" width="4" height="10" rx="1.5" fill="#475569" />

        {/* Lower Ventilation / Accent Grille */}
        <rect x="52" y="68" width="22" height="14" rx="2" fill="#0F172A" />
        <line x1="56" y1="72" x2="70" y2="72" stroke="url(#gasGold)" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="56" y1="75" x2="70" y2="75" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="56" y1="78" x2="70" y2="78" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
      </g>

      {/* Fuel Hose and Nozzle */}
      <g filter="url(#gasShadow)">
        {/* Flexible Hanging Hose */}
        <path
          d="M42 62 C34 68 32 82 40 85 C42 86 44 85 45 83"
          stroke="#0F172A"
          strokeWidth="3.5"
          strokeLinecap="round"
          fill="none"
        />
        {/* Fuel Nozzle Handle */}
        <path d="M37 54 L32 50 L34 45 L38 48 Z" fill="url(#gasGold)" />
        <path d="M32 50 L26 44 L28 42 L34 48 Z" fill="#94A3B8" />
      </g>

      {/* Fuel Drop Badge in Top Corner */}
      <g transform="translate(86, 50)" filter="url(#gasShadow)">
        <circle cx="6" cy="6" r="10" fill="#FFFFFF" />
        <circle cx="6" cy="6" r="8.5" fill="url(#gasGold)" />
        {/* Drop icon */}
        <path
          d="M6 1 C6 1 2 6 2 8 C2 10.2 3.8 12 6 12 C8.2 12 10 10.2 10 8 C10 6 6 1 6 1 Z"
          fill="#FFFFFF"
        />
      </g>
    </svg>
  );
}

// 10. تشغيل مارسيليا (حافلة وفان أسطول مارسيليا السياحي + خطوط الحركة والتشغيل الذهبية + درع العمليات)
export function MarseilleOperationsIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="moNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0B1E36" />
        </linearGradient>
        <linearGradient id="moGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id="moGlass" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#38BDF8" stopOpacity="0.85" />
          <stop offset="1" stopColor="#0284C7" stopOpacity="0.95" />
        </linearGradient>
        <filter id="moShadow" x="-10%" y="-10%" width="125%" height="130%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
        </filter>
      </defs>

      {/* Dynamic Operational Route Arcs in Background */}
      <g opacity="0.85">
        <path
          d="M16 68 C30 42 70 34 104 54"
          stroke="#E2E8F0"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M18 68 C32 44 70 36 102 54"
          stroke="#F59E0B"
          strokeWidth="1.8"
          strokeDasharray="4 3"
          strokeLinecap="round"
        />
      </g>

      {/* Operations Crest / Star in Top Left */}
      <g filter="url(#moShadow)">
        <circle cx="28" cy="32" r="14" fill="url(#moNavy)" stroke="#0F2B48" strokeWidth="1" />
        {/* Golden Marseille Emblem Compass/M Star */}
        <polygon points="28,22 30.5,29.5 38,32 30.5,34.5 28,42 25.5,34.5 18,32 25.5,29.5" fill="url(#moGold)" />
        <circle cx="28" cy="32" r="2.5" fill="#FFFFFF" />
      </g>

      {/* Modern Marseille Fleet Bus in Motion */}
      <g filter="url(#moShadow)">
        {/* Shadow */}
        <ellipse cx="64" cy="98" rx="42" ry="4.5" fill="#0F172A" fillOpacity="0.2" />

        {/* Bus Body */}
        <path
          d="M26 76 C26 71 31 64 42 63 L92 63 C101 63 106 68 108 74 L109 88 C109 91 107 93 103 93 L31 93 C27 93 26 90 26 86 Z"
          fill="url(#moNavy)"
        />

        {/* Aerodynamic Roof Line */}
        <path
          d="M32 68 C36 65 42 64 47 64 L92 64 C99 64 103 67 106 72 L32 72 Z"
          fill="#334155"
        />

        {/* Panoramic Side Windows */}
        <rect x="42" y="68" width="11" height="8" rx="1.5" fill="url(#moGlass)" />
        <rect x="56" y="68" width="11" height="8" rx="1.5" fill="url(#moGlass)" />
        <rect x="70" y="68" width="11" height="8" rx="1.5" fill="url(#moGlass)" />
        <rect x="84" y="68" width="11" height="8" rx="1.5" fill="url(#moGlass)" />

        {/* Front Windshield */}
        <path
          d="M97 68 L104 69 C106 72 106 75 105 78 L97 78 Z"
          fill="url(#moGlass)"
        />

        {/* Golden Dynamic Speed Wave */}
        <path
          d="M28 82 C48 82 72 80 106 82 L107 84 C72 83 48 85 28 85 Z"
          fill="url(#moGold)"
        />

        {/* Marseille Travel Signature Fleet Text Tag */}
        <rect x="44" y="87" width="30" height="3" rx="1" fill="#F8FAFC" fillOpacity="0.75" />

        {/* Headlight */}
        <circle cx="106" cy="88" r="2.2" fill="#FDE047" />

        {/* Wheels */}
        <circle cx="44" cy="93" r="6.5" fill="#0B132B" />
        <circle cx="44" cy="93" r="3.5" fill="#CBD5E1" />
        <circle cx="44" cy="93" r="1.5" fill="#0B132B" />

        <circle cx="88" cy="93" r="6.5" fill="#0B132B" />
        <circle cx="88" cy="93" r="3.5" fill="#CBD5E1" />
        <circle cx="88" cy="93" r="1.5" fill="#0B132B" />
      </g>

      {/* Checkmark / Active Operation Badge in Top Right */}
      <g filter="url(#moShadow)">
        <circle cx="94" cy="34" r="12" fill="url(#moGold)" stroke="#B45309" strokeWidth="1" />
        <circle cx="94" cy="34" r="9.5" stroke="#FEF08A" strokeWidth="1" strokeDasharray="2 2" fill="none" />
        <path
          d="M89 34 L93 38 L99 31"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

// 11. السائقين والسيارات (شارة السائق المحترف + عجلة القيادة + سيارة أسطول مارسيليا)
export function DriversVehiclesIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="dvNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0B1E36" />
        </linearGradient>
        <linearGradient id="dvGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id="dvGlass" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#38BDF8" stopOpacity="0.85" />
          <stop offset="1" stopColor="#0284C7" stopOpacity="0.95" />
        </linearGradient>
        <filter id="dvShadow" x="-10%" y="-10%" width="125%" height="130%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
        </filter>
      </defs>

      {/* Professional Driver Badge & Steering Wheel in Background */}
      <g filter="url(#dvShadow)">
        {/* Outer Circular Steering Wheel Ring */}
        <circle cx="44" cy="42" r="24" stroke="#1E293B" strokeWidth="5" fill="none" />
        {/* Inner Hub */}
        <circle cx="44" cy="42" r="7.5" fill="url(#dvNavy)" stroke="#334155" strokeWidth="1.5" />
        {/* Golden Emblem on Hub */}
        <circle cx="44" cy="42" r="3" fill="url(#dvGold)" />
        {/* Steering Spokes */}
        <line x1="44" y1="18" x2="44" y2="34.5" stroke="#1E293B" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="23" y1="50" x2="37.5" y2="44.5" stroke="#1E293B" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="65" y1="50" x2="50.5" y2="44.5" stroke="#1E293B" strokeWidth="3.5" strokeLinecap="round" />
      </g>

      {/* Driver ID Badge / Captain Avatar in Top Right */}
      <g filter="url(#dvShadow)">
        <circle cx="86" cy="34" r="16" fill="url(#dvNavy)" stroke="#0F2B48" strokeWidth="1.5" />
        {/* Golden Laurels / Ring */}
        <circle cx="86" cy="34" r="13" stroke="url(#dvGold)" strokeWidth="1" strokeDasharray="3 2" fill="none" />
        {/* Driver Head / Cap */}
        <circle cx="86" cy="28" r="4.5" fill="#F8FAFC" />
        <path d="M80 27 Q86 23 92 27 L92 28 Q86 26 80 28 Z" fill="url(#dvGold)" />
        {/* Driver Shoulders */}
        <path d="M78 43 C78 37 82 35 86 35 C90 35 94 37 94 43 Z" fill="#F8FAFC" />
        {/* Tie / Uniform detail */}
        <polygon points="86,36 84.5,41 86,43 87.5,41" fill="url(#dvGold)" />
      </g>

      {/* Modern Fleet Transport Vehicle in Foreground */}
      <g filter="url(#dvShadow)">
        {/* Shadow */}
        <ellipse cx="62" cy="96" rx="42" ry="4.5" fill="#0F172A" fillOpacity="0.2" />

        {/* Vehicle Body */}
        <path
          d="M22 80 C22 75 27 68 38 67 L88 67 C97 67 102 72 104 78 L105 88 C105 91 103 93 99 93 L27 93 C23 93 22 90 22 86 Z"
          fill="url(#dvNavy)"
        />

        {/* Windows */}
        <rect x="36" y="71" width="13" height="7.5" rx="1.5" fill="url(#dvGlass)" />
        <rect x="52" y="71" width="13" height="7.5" rx="1.5" fill="url(#dvGlass)" />
        <rect x="68" y="71" width="13" height="7.5" rx="1.5" fill="url(#dvGlass)" />
        <path d="M84 71 L97 72 C99 75 99 77 98 78.5 L84 78.5 Z" fill="url(#dvGlass)" />

        {/* Golden Side Accent Belt */}
        <path d="M24 83 L101 83 L102 85 L24 85 Z" fill="url(#dvGold)" />

        {/* Front Headlight */}
        <circle cx="102" cy="87" r="2" fill="#FDE047" />

        {/* Wheels */}
        <circle cx="40" cy="92" r="6" fill="#0B132B" />
        <circle cx="40" cy="92" r="3" fill="#CBD5E1" />
        <circle cx="40" cy="92" r="1.5" fill="#0B132B" />

        <circle cx="84" cy="92" r="6" fill="#0B132B" />
        <circle cx="84" cy="92" r="3" fill="#CBD5E1" />
        <circle cx="84" cy="92" r="1.5" fill="#0B132B" />
      </g>
    </svg>
  );
}

// 12. سيارات الخارج (حسابات أصحاب السيارات وشيت الإكسيل + سيارات النقل السياحي الخارجية)
export function ExternalCarsReportIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="ecNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0B1E36" />
        </linearGradient>
        <linearGradient id="ecGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id="ecDocGrad" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#F1F5F9" />
        </linearGradient>
        <linearGradient id="ecGlass" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#38BDF8" stopOpacity="0.85" />
          <stop offset="1" stopColor="#0284C7" stopOpacity="0.95" />
        </linearGradient>
        <filter id="ecShadow" x="-10%" y="-10%" width="125%" height="130%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
        </filter>
      </defs>

      {/* Spreadsheet / Calculation Sheet in Background */}
      <g filter="url(#ecShadow)">
        <rect x="22" y="16" width="76" height="58" rx="8" fill="url(#ecDocGrad)" stroke="#CBD5E1" strokeWidth="1.5" />
        {/* Document Header Bar */}
        <rect x="22" y="16" width="76" height="15" rx="8" fill="url(#ecNavy)" />
        <rect x="22" y="27" width="76" height="4" fill="url(#ecNavy)" />
        {/* Table Rows & Cells */}
        <line x1="22" y1="41" x2="98" y2="41" stroke="#E2E8F0" strokeWidth="1" />
        <line x1="22" y1="52" x2="98" y2="52" stroke="#E2E8F0" strokeWidth="1" />
        <line x1="22" y1="63" x2="98" y2="63" stroke="#E2E8F0" strokeWidth="1" />
        {/* Vertical Column Separators */}
        <line x1="48" y1="31" x2="48" y2="74" stroke="#E2E8F0" strokeWidth="1" />
        <line x1="72" y1="31" x2="72" y2="74" stroke="#E2E8F0" strokeWidth="1" />
        {/* Cell Value Marks */}
        <rect x="28" y="35" width="14" height="2.5" rx="1" fill="#94A3B8" />
        <rect x="54" y="35" width="12" height="2.5" rx="1" fill="#94A3B8" />
        <rect x="78" y="35" width="14" height="2.5" rx="1" fill="url(#ecGold)" />

        <rect x="28" y="46" width="16" height="2.5" rx="1" fill="#94A3B8" />
        <rect x="54" y="46" width="10" height="2.5" rx="1" fill="#94A3B8" />
        <rect x="78" y="46" width="12" height="2.5" rx="1" fill="url(#ecGold)" />

        <rect x="28" y="57" width="12" height="2.5" rx="1" fill="#94A3B8" />
        <rect x="54" y="57" width="14" height="2.5" rx="1" fill="#94A3B8" />
        <rect x="78" y="57" width="15" height="2.5" rx="1" fill="url(#ecGold)" />

        {/* Golden Coin / Stamp on Top Right */}
        <circle cx="86" cy="24" r="7" fill="url(#ecGold)" stroke="#B45309" strokeWidth="1" />
        <text x="86" y="27" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontWeight="bold">E</text>
      </g>

      {/* External Transport Minibus / Van in Foreground */}
      <g filter="url(#ecShadow)">
        {/* Ground Shadow */}
        <ellipse cx="60" cy="103" rx="46" ry="4.5" fill="#0F172A" fillOpacity="0.18" />

        {/* Van Main Body */}
        <path
          d="M16 86 C16 80 20 73 30 72 L86 72 C96 72 101 77 103 84 L104 95 C104 98 102 100 98 100 L22 100 C18 100 16 98 16 93 Z"
          fill="url(#ecNavy)"
        />

        {/* Windows */}
        <rect x="28" y="76" width="15" height="8" rx="1.5" fill="url(#ecGlass)" />
        <rect x="47" y="76" width="15" height="8" rx="1.5" fill="url(#ecGlass)" />
        <rect x="66" y="76" width="15" height="8" rx="1.5" fill="url(#ecGlass)" />
        <path d="M84 76 L96 77 C98 80 98 82 97 84 L84 84 Z" fill="url(#ecGlass)" />

        {/* Golden Fleet Trim Stripe */}
        <path d="M18 89 L100 89 L101 91 L18 91 Z" fill="url(#ecGold)" />

        {/* Front Headlight */}
        <circle cx="101" cy="94" r="2.2" fill="#FDE047" />

        {/* Wheels */}
        <circle cx="36" cy="99" r="6.5" fill="#0B132B" />
        <circle cx="36" cy="99" r="3.2" fill="#CBD5E1" />
        <circle cx="36" cy="99" r="1.5" fill="#0B132B" />

        <circle cx="82" cy="99" r="6.5" fill="#0B132B" />
        <circle cx="82" cy="99" r="3.2" fill="#CBD5E1" />
        <circle cx="82" cy="99" r="1.5" fill="#0B132B" />
      </g>
    </svg>
  );
}

// 13. حجز وتشغيل الطلاب (حافلة النقل الجامعي مع كشف الركاب والجدول اليومي)
export function StudentDispatchIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="sdNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0B1E36" />
        </linearGradient>
        <linearGradient id="sdGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id="sdGlass" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#38BDF8" stopOpacity="0.85" />
          <stop offset="1" stopColor="#0284C7" stopOpacity="0.9" />
        </linearGradient>
        <filter id="sdShadow" x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
        </filter>
      </defs>

      {/* Background Student Attendance Clipboard */}
      <g filter="url(#sdShadow)">
        <rect x="42" y="16" width="58" height="74" rx="4" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
        {/* Clip at top */}
        <rect x="58" y="12" width="26" height="8" rx="2" fill="#475569" />
        <circle cx="71" cy="16" r="2" fill="#FFFFFF" />

        {/* Header bar on sheet */}
        <rect x="48" y="26" width="32" height="4" rx="1" fill="url(#sdGold)" />
        <rect x="83" y="26" width="12" height="4" rx="1" fill="#94A3B8" />

        {/* Lines representing student names and tickmarks */}
        <rect x="48" y="35" width="28" height="3" rx="1" fill="#334155" />
        <circle cx="89" cy="36.5" r="2.5" fill="#10B981" />

        <rect x="48" y="43" width="34" height="3" rx="1" fill="#64748B" />
        <circle cx="89" cy="44.5" r="2.5" fill="#10B981" />

        <rect x="48" y="51" width="30" height="3" rx="1" fill="#64748B" />
        <circle cx="89" cy="52.5" r="2.5" fill="#10B981" />

        <rect x="48" y="59" width="36" height="3" rx="1" fill="#94A3B8" />
        <circle cx="89" cy="60.5" r="2.5" fill="#10B981" />
      </g>

      {/* University Fleet Bus in Foreground */}
      <g filter="url(#sdShadow)">
        {/* Ground shadow */}
        <ellipse cx="50" cy="106" rx="38" ry="4" fill="#0F172A" fillOpacity="0.2" />

        {/* Bus Body */}
        <path
          d="M12 68 C12 62 16 56 24 55 L72 55 C82 55 86 60 88 66 L89 96 C89 99 87 101 84 101 L18 101 C14 101 12 99 12 95 Z"
          fill="url(#sdNavy)"
        />

        {/* Windows */}
        <rect x="22" y="60" width="12" height="9" rx="1.5" fill="url(#sdGlass)" />
        <rect x="37" y="60" width="12" height="9" rx="1.5" fill="url(#sdGlass)" />
        <rect x="52" y="60" width="12" height="9" rx="1.5" fill="url(#sdGlass)" />
        <path d="M67 60 L79 61 C81 64 81 66 80 69 L67 69 Z" fill="url(#sdGlass)" />

        {/* Golden Trim Stripe */}
        <path d="M12 75 L86 75 L87 78 L12 78 Z" fill="url(#sdGold)" />

        {/* Bus Grill & Headlight */}
        <circle cx="85.5" cy="88" r="2.5" fill="#FEF08A" />
        <rect x="86" y="93" width="3" height="4" rx="1" fill="#E2E8F0" />

        {/* Wheels */}
        <circle cx="28" cy="101" r="7" fill="#0B132B" />
        <circle cx="28" cy="101" r="3.5" fill="#CBD5E1" />
        <circle cx="28" cy="101" r="1.5" fill="#0B132B" />

        <circle cx="68" cy="101" r="7" fill="#0B132B" />
        <circle cx="68" cy="101" r="3.5" fill="#CBD5E1" />
        <circle cx="68" cy="101" r="1.5" fill="#0B132B" />
      </g>
    </svg>
  );
}

// 14. حجز الرحلات (حافلة سياحية فاخرة تنطلق نحو الوجهة الساحلية مع تذكرة وتقويم الحجز المؤكد ودبوس الموقع الذهبي)
export function TripBookingIcon({ className = 'w-14 h-14', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      {...props}
    >
      <defs>
        <linearGradient id="tbNavy" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1E3A5F" />
          <stop offset="1" stopColor="#0B1E36" />
        </linearGradient>
        <linearGradient id="tbGold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id="tbGlass" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#38BDF8" stopOpacity="0.9" />
          <stop offset="1" stopColor="#0284C7" stopOpacity="0.95" />
        </linearGradient>
        <linearGradient id="tbSunset" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#FEF3C7" />
          <stop offset="1" stopColor="#E2E8F0" />
        </linearGradient>
        <filter id="tbShadow" x="-10%" y="-10%" width="125%" height="130%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.15" />
        </filter>
      </defs>

      {/* Scenic Travel Horizon Backdrop */}
      <g filter="url(#tbShadow)">
        <ellipse cx="60" cy="50" rx="44" ry="34" fill="url(#tbSunset)" />
        {/* Coastal Dunes / Mountains in Distance */}
        <path d="M22 66 Q40 48 58 64 Q76 46 98 66 Z" fill="#CBD5E1" opacity="0.6" />
        <path d="M30 68 Q52 54 74 67 Q88 56 100 68 Z" fill="#94A3B8" opacity="0.5" />
        {/* Golden Sun on Horizon */}
        <circle cx="78" cy="38" r="8" fill="url(#tbGold)" />
      </g>

      {/* Booking Calendar Ticket / Voucher Badge at Top Left */}
      <g filter="url(#tbShadow)">
        <rect x="18" y="14" width="34" height="40" rx="4" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
        {/* Calendar Red/Navy Top Strip */}
        <path d="M18 18 C18 15.8 19.8 14 22 14 L48 14 C50.2 14 52 15.8 52 18 L52 24 L18 24 Z" fill="url(#tbNavy)" />
        {/* Calendar Binders */}
        <rect x="24" y="11" width="3" height="6" rx="1.5" fill="#F59E0B" />
        <rect x="43" y="11" width="3" height="6" rx="1.5" fill="#F59E0B" />
        {/* Confirmed Trip Green Checkmark Badge */}
        <circle cx="35" cy="36" r="10" fill="#ECFDF5" stroke="#10B981" strokeWidth="1.5" />
        <path d="M30 36 L33.5 39.5 L40 33" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {/* Booking lines */}
        <rect x="23" y="47" width="24" height="2" rx="1" fill="#94A3B8" />
      </g>

      {/* Golden Destination Map Pin */}
      <g filter="url(#tbShadow)">
        <path
          d="M94 20 C88.5 20 84 24.5 84 30 C84 38 94 47 94 47 C94 47 104 38 104 30 C104 24.5 99.5 20 94 20 Z"
          fill="url(#tbGold)"
        />
        <circle cx="94" cy="29" r="3.5" fill="#FFFFFF" />
      </g>

      {/* S-Highway Path */}
      <path
        d="M10 88 C32 88 44 76 68 76 C88 76 98 84 114 84"
        stroke="#334155"
        strokeWidth="4"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M14 88 C34 88 44 76 68 76 C88 76 98 84 110 84"
        stroke="#F8FAFC"
        strokeWidth="1.2"
        strokeDasharray="3 3"
        fill="none"
      />

      {/* High-Deck VIP Tourism Bus in Foreground */}
      <g filter="url(#tbShadow)">
        {/* Ground shadow */}
        <ellipse cx="64" cy="106" rx="42" ry="4" fill="#0F172A" fillOpacity="0.22" />

        {/* Bus Body */}
        <path
          d="M20 74 C20 66 26 58 36 57 L90 57 C98 57 103 62 105 69 L106 97 C106 100 104 102 101 102 L26 102 C22.7 102 20 99.3 20 96 Z"
          fill="url(#tbNavy)"
        />

        {/* Aerodynamic Roof & Luggage AC Pod */}
        <path d="M38 54 C42 53 76 53 84 54 L86 57 L36 57 Z" fill="#334155" />
        <rect x="52" y="52" width="22" height="4" rx="2" fill="#475569" />

        {/* Panoramic Side Windows */}
        <rect x="32" y="62" width="14" height="11" rx="1.5" fill="url(#tbGlass)" />
        <rect x="49" y="62" width="14" height="11" rx="1.5" fill="url(#tbGlass)" />
        <rect x="66" y="62" width="14" height="11" rx="1.5" fill="url(#tbGlass)" />
        {/* Front Curved Windshield */}
        <path d="M83 62 L98 63 C100 66 101 70 99 73 L83 73 Z" fill="url(#tbGlass)" />

        {/* Passenger Silhouettes */}
        <circle cx="39" cy="67" r="2.2" fill="#0B1E36" opacity="0.6" />
        <circle cx="56" cy="67" r="2.2" fill="#0B1E36" opacity="0.6" />
        <circle cx="73" cy="67" r="2.2" fill="#0B1E36" opacity="0.6" />

        {/* Golden Tourism Speed Stripe */}
        <path d="M20 80 L102 80 L103 83 L20 83 Z" fill="url(#tbGold)" />

        {/* Lower Luggage Compartment Doors Handles */}
        <line x1="34" y1="91" x2="44" y2="91" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="52" y1="91" x2="62" y2="91" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="70" y1="91" x2="80" y2="91" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />

        {/* Headlight & Indicator */}
        <circle cx="102" cy="89" r="2.5" fill="#FEF08A" />
        <rect x="103" y="93" width="2" height="3" rx="0.8" fill="#F59E0B" />

        {/* Wheels */}
        <circle cx="36" cy="101" r="7" fill="#0B132B" />
        <circle cx="36" cy="101" r="3.5" fill="#CBD5E1" />
        <circle cx="36" cy="101" r="1.5" fill="#0B132B" />

        <circle cx="86" cy="101" r="7" fill="#0B132B" />
        <circle cx="86" cy="101" r="3.5" fill="#CBD5E1" />
        <circle cx="86" cy="101" r="1.5" fill="#0B132B" />
      </g>
    </svg>
  );
}









// import React from 'react';

// interface IconProps extends React.SVGProps<SVGSVGElement> {
//   className?: string;
// }

// // 1. الجامعات (مبنى الجامعة العريق بالأعمدة + حافلة السفر الأنيقة في المقدمة)
// export function UniversityBusIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="uniBg" x1="60" y1="10" x2="60" y2="110" gradientUnits="userSpaceOnUse">
//           <stop stopColor="#F1F5F9" />
//           <stop offset="1" stopColor="#E2E8F0" />
//         </linearGradient>
//         <linearGradient id="navyGrad" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0B1E36" />
//         </linearGradient>
//         <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#F59E0B" />
//           <stop offset="1" stopColor="#B45309" />
//         </linearGradient>
//         <linearGradient id="busGlass" x1="0" y1="0" x2="0" y2="1">
//           <stop stopColor="#38BDF8" stopOpacity="0.8" />
//           <stop offset="1" stopColor="#0284C7" stopOpacity="0.9" />
//         </linearGradient>
//         <filter id="softShadow" x="-10%" y="-10%" width="120%" height="130%">
//           <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.12" />
//         </filter>
//       </defs>

//       {/* University Building */}
//       <g filter="url(#softShadow)">
//         {/* Base steps */}
//         <rect x="18" y="76" width="76" height="5" rx="1.5" fill="#334155" />
//         <rect x="22" y="72" width="68" height="4" rx="1" fill="#475569" />
        
//         {/* Main Wall */}
//         <rect x="26" y="44" width="60" height="28" fill="#1E293B" />
        
//         {/* Columns */}
//         <rect x="30" y="46" width="6" height="26" rx="1" fill="#E2E8F0" />
//         <rect x="42" y="46" width="6" height="26" rx="1" fill="#E2E8F0" />
//         <rect x="54" y="46" width="6" height="26" rx="1" fill="#E2E8F0" />
//         <rect x="66" y="46" width="6" height="26" rx="1" fill="#E2E8F0" />
//         <rect x="76" y="46" width="6" height="26" rx="1" fill="#E2E8F0" />

//         {/* Architrave / Frieze */}
//         <rect x="24" y="40" width="64" height="4" fill="#334155" />

//         {/* Triangular Pediment */}
//         <polygon points="56,22 18,40 94,40" fill="url(#navyGrad)" />
//         {/* Pediment Golden Emblem */}
//         <circle cx="56" cy="33" r="3.5" fill="url(#goldGrad)" />

//         {/* Top Flagpole & Flag */}
//         <line x1="56" y1="22" x2="56" y2="14" stroke="#475569" strokeWidth="1.5" strokeLinecap="round" />
//         <polygon points="56,15 63,17.5 56,20" fill="url(#goldGrad)" />
//       </g>

//       {/* Modern Travel Bus in Foreground */}
//       <g filter="url(#softShadow)">
//         {/* Bus Shadow */}
//         <ellipse cx="68" cy="98" rx="36" ry="4" fill="#0F172A" fillOpacity="0.2" />

//         {/* Bus Main Body */}
//         <path
//           d="M32 78 C32 74 36 68 44 67 L88 67 C95 67 101 71 102 77 L103 89 C103 91 101 93 98 93 L36 93 C33 93 32 91 32 88 Z"
//           fill="url(#navyGrad)"
//         />

//         {/* Bus Upper Trim & Aerodynamic Roof */}
//         <path
//           d="M36 71 C38 69 43 68 47 68 L88 68 C94 68 98 71 100 75 L36 75 Z"
//           fill="#334155"
//         />

//         {/* Side Passenger Windows */}
//         <rect x="48" y="72" width="10" height="7" rx="1.5" fill="url(#busGlass)" />
//         <rect x="61" y="72" width="10" height="7" rx="1.5" fill="url(#busGlass)" />
//         <rect x="74" y="72" width="10" height="7" rx="1.5" fill="url(#busGlass)" />

//         {/* Front Panoramic Windshield */}
//         <path
//           d="M87 72 L98 73 C100 76 100 79 99 81 L87 81 Z"
//           fill="url(#busGlass)"
//         />

//         {/* Golden Speed Line Decor */}
//         <path d="M34 83 L96 83 L100 85 L35 85 Z" fill="url(#goldGrad)" />

//         {/* Front Headlight */}
//         <circle cx="100" cy="88" r="2" fill="#FDE047" />

//         {/* Wheels */}
//         <circle cx="48" cy="93" r="6" fill="#0B132B" />
//         <circle cx="48" cy="93" r="3.2" fill="#CBD5E1" />
//         <circle cx="48" cy="93" r="1.5" fill="#0B132B" />

//         <circle cx="86" cy="93" r="6" fill="#0B132B" />
//         <circle cx="86" cy="93" r="3.2" fill="#CBD5E1" />
//         <circle cx="86" cy="93" r="1.5" fill="#0B132B" />
//       </g>
//     </svg>
//   );
// }

// // 2. الرحلات والمشاوير (مسار الطريق + نقاط الموقع الذهبية والكحلية + حافلة سريعة)
// export function TripsRoutesIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="routeNavy" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0F172A" />
//         </linearGradient>
//         <linearGradient id="routeGold" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#F59E0B" />
//           <stop offset="1" stopColor="#D97706" />
//         </linearGradient>
//         <linearGradient id="busGlass2" x1="0" y1="0" x2="0" y2="1">
//           <stop stopColor="#38BDF8" />
//           <stop offset="1" stopColor="#0369A1" />
//         </linearGradient>
//         <filter id="routeShadow" x="-10%" y="-10%" width="125%" height="130%">
//           <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#0F172A" floodOpacity="0.15" />
//         </filter>
//       </defs>

//       {/* Background Soft Route Cloud */}
//       <path
//         d="M28 42 C40 32 80 30 96 46 C105 56 100 78 84 84 C68 90 40 86 28 76 C18 66 18 50 28 42 Z"
//         fill="#F1F5F9"
//         fillOpacity="0.8"
//       />

//       {/* S-Curved Highway / Route */}
//       <path
//         d="M20 78 C34 78 35 48 55 48 C75 48 78 68 98 68"
//         stroke="#1E293B"
//         strokeWidth="6"
//         strokeLinecap="round"
//         fill="none"
//       />
//       {/* Route Dotted Centerline */}
//       <path
//         d="M22 78 C35 78 36 48 55 48 C74 48 77 68 96 68"
//         stroke="#F8FAFC"
//         strokeWidth="1.5"
//         strokeDasharray="3 3"
//         fill="none"
//       />

//       {/* Large Start Pin (Navy) */}
//       <g filter="url(#routeShadow)">
//         <path
//           d="M26 22 C19.5 22 14 27.5 14 34 C14 43 26 53 26 53 C26 53 38 43 38 34 C38 27.5 32.5 22 26 22 Z"
//           fill="url(#routeNavy)"
//         />
//         <circle cx="26" cy="33" r="4.5" fill="#FFFFFF" />
//       </g>

//       {/* Destination Pin (Gold) */}
//       <g filter="url(#routeShadow)">
//         <path
//           d="M94 36 C89 36 85 40 85 45 C85 52 94 60 94 60 C94 60 103 52 103 45 C103 40 99 36 94 36 Z"
//           fill="url(#routeGold)"
//         />
//         <circle cx="94" cy="44" r="3.2" fill="#FFFFFF" />
//       </g>

//       {/* Route Milestones / Dots */}
//       <circle cx="28" cy="78" r="3.5" fill="url(#routeGold)" />
//       <circle cx="48" cy="54" r="3" fill="url(#routeGold)" />

//       {/* Bus travelling on the road */}
//       <g filter="url(#routeShadow)">
//         <ellipse cx="68" cy="88" rx="22" ry="3.5" fill="#0F172A" fillOpacity="0.2" />

//         {/* Bus Body */}
//         <path
//           d="M48 70 C48 67 52 64 57 64 L82 64 C87 64 91 67 92 71 L93 80 C93 82 91 84 88 84 L51 84 C49 84 48 82 48 80 Z"
//           fill="url(#routeNavy)"
//         />
//         {/* Bus Windows */}
//         <rect x="58" y="67" width="7" height="5" rx="1" fill="url(#busGlass2)" />
//         <rect x="67" y="67" width="7" height="5" rx="1" fill="url(#busGlass2)" />
//         <path d="M76 67 L88 68 C89 70 89 72 88 74 L76 74 Z" fill="url(#busGlass2)" />

//         {/* Gold stripe */}
//         <line x1="50" y1="77" x2="88" y2="77" stroke="#F59E0B" strokeWidth="1.5" />

//         {/* Headlight */}
//         <circle cx="90" cy="80" r="1.5" fill="#FDE047" />

//         {/* Wheels */}
//         <circle cx="58" cy="84" r="4" fill="#0F172A" />
//         <circle cx="58" cy="84" r="2" fill="#CBD5E1" />
//         <circle cx="80" cy="84" r="4" fill="#0F172A" />
//         <circle cx="80" cy="84" r="2" fill="#CBD5E1" />
//       </g>
//     </svg>
//   );
// }

// // 3. الصيانة (واجهة الأتوبيس + مفتاح الصيانة الكحلي + الترس الذهبي)
// export function MaintenanceBusIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="mNavy" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0B1A2F" />
//         </linearGradient>
//         <linearGradient id="mGold" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#F59E0B" />
//           <stop offset="1" stopColor="#B45309" />
//         </linearGradient>
//         <linearGradient id="windshield" x1="0" y1="0" x2="0" y2="1">
//           <stop stopColor="#1E293B" />
//           <stop offset="0.6" stopColor="#38BDF8" stopOpacity="0.8" />
//           <stop offset="1" stopColor="#0284C7" />
//         </linearGradient>
//         <filter id="mShadow" x="-10%" y="-10%" width="125%" height="130%">
//           <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.16" />
//         </filter>
//       </defs>

//       {/* Bus Front Face */}
//       <g filter="url(#mShadow)">
//         {/* Bus Shadow */}
//         <ellipse cx="50" cy="94" rx="28" ry="4" fill="#0F172A" fillOpacity="0.2" />

//         {/* Bus Exterior Frame */}
//         <path
//           d="M26 32 C26 25 34 22 50 22 C66 22 74 25 74 32 L75 80 C75 85 71 88 66 88 L34 88 C29 88 25 85 25 80 Z"
//           fill="#F8FAFC"
//           stroke="#0F2B48"
//           strokeWidth="3.5"
//         />

//         {/* Mirrors */}
//         <rect x="18" y="38" width="5" height="12" rx="2" fill="#0F2B48" />
//         <line x1="23" y1="42" x2="26" y2="44" stroke="#0F2B48" strokeWidth="2.5" />
//         <rect x="77" y="38" width="5" height="12" rx="2" fill="#0F2B48" />
//         <line x1="77" y1="42" x2="74" y2="44" stroke="#0F2B48" strokeWidth="2.5" />

//         {/* Upper Destination Sign / Tint */}
//         <rect x="34" y="27" width="32" height="5" rx="1.5" fill="#0F172A" />

//         {/* Panoramic Windshield */}
//         <path
//           d="M29 36 L71 36 C72 36 73 37 73 39 L71 62 C71 64 69 65 67 65 L33 65 C31 65 29 64 29 62 L27 39 C27 37 28 36 29 36 Z"
//           fill="url(#windshield)"
//         />

//         {/* Windshield Wiper */}
//         <line x1="50" y1="62" x2="62" y2="52" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />

//         {/* Grille / Bumper Area */}
//         <rect x="36" y="74" width="28" height="6" rx="2" fill="#1E293B" />
//         <line x1="40" y1="77" x2="60" y2="77" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />

//         {/* Headlights */}
//         <path d="M28 72 Q31 71 33 74 L30 76 Z" fill="#FDE047" stroke="#0F2B48" strokeWidth="1" />
//         <path d="M72 72 Q69 71 67 74 L70 76 Z" fill="#FDE047" stroke="#0F2B48" strokeWidth="1" />

//         {/* Wheels */}
//         <rect x="25" y="86" width="7" height="6" rx="2" fill="#0F172A" />
//         <rect x="68" y="86" width="7" height="6" rx="2" fill="#0F172A" />
//       </g>

//       {/* Golden Gear in Background of Tool */}
//       <g filter="url(#mShadow)">
//         <path
//           d="M86 64 L89 64 L90 67 L93 68 L95 66 L97 68 L96 71 L98 73 L101 73 L101 76 L98 77 L97 80 L99 82 L97 84 L94 83 L92 85 L92 88 L89 88 L88 85 L85 84 L83 86 L81 84 L83 81 L82 78 L79 78 L79 75 L82 74 L83 71 L81 69 L83 67 L86 68 Z"
//           fill="url(#mGold)"
//         />
//         <circle cx="90" cy="76" r="4.5" fill="#FFFFFF" />
//       </g>

//       {/* Slanted Heavy Wrench */}
//       <g filter="url(#mShadow)">
//         <g transform="rotate(-38 72 74)">
//           {/* Wrench Handle */}
//           <rect x="68" y="46" width="9" height="38" rx="4.5" fill="url(#mNavy)" />
//           {/* Accent Line on Handle */}
//           <line x1="72.5" y1="55" x2="72.5" y2="76" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />
          
//           {/* Top Wrench Head */}
//           <path
//             d="M65 44 C63 41 63 36 67 33 C71 30 76 30 80 33 C84 36 84 41 82 44 L78 41 C76 39 71 39 69 41 Z"
//             fill="url(#mNavy)"
//           />

//           {/* Bottom Ring Head */}
//           <circle cx="72.5" cy="83" r="6" fill="url(#mNavy)" />
//           <circle cx="72.5" cy="83" r="2.8" fill="#F8FAFC" />
//         </g>
//       </g>
//     </svg>
//   );
// }

// // 4. مصاريف السائقين (فاتورة الحسابات + عجلة القيادة + محفظة السائق + عملة ذهبية)
// export function DriverExpensesIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="deNavy" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0B1A2F" />
//         </linearGradient>
//         <linearGradient id="deGold" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#F59E0B" />
//           <stop offset="1" stopColor="#D97706" />
//         </linearGradient>
//         <filter id="deShadow" x="-10%" y="-10%" width="125%" height="130%">
//           <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
//         </filter>
//       </defs>

//       {/* Steering Wheel in Background */}
//       <g filter="url(#deShadow)">
//         <circle cx="82" cy="40" r="18" stroke="#1E293B" strokeWidth="4.5" fill="none" />
//         <circle cx="82" cy="40" r="5" fill="#1E293B" />
//         <line x1="82" y1="22" x2="82" y2="35" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
//         <line x1="66" y1="46" x2="78" y2="42" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
//         <line x1="98" y1="46" x2="86" y2="42" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
//       </g>

//       {/* Receipt Paper */}
//       <g filter="url(#deShadow)">
//         <path
//           d="M24 24 L56 24 C57 24 58 25 58 26 L58 74 L54 71 L50 74 L46 71 L42 74 L38 71 L34 74 L30 71 L26 74 L22 71 L22 26 C22 25 23 24 24 24 Z"
//           fill="#FFFFFF"
//           stroke="#CBD5E1"
//           strokeWidth="1.5"
//         />
//         {/* Receipt lines */}
//         <line x1="28" y1="34" x2="52" y2="34" stroke="#1E293B" strokeWidth="2.5" strokeLinecap="round" />
//         <line x1="28" y1="41" x2="48" y2="41" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
//         <line x1="28" y1="47" x2="44" y2="47" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
//         <line x1="28" y1="53" x2="50" y2="53" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
//         <line x1="28" y1="62" x2="40" y2="62" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" />
//       </g>

//       {/* Driver Leather Wallet */}
//       <g filter="url(#deShadow)">
//         <rect x="52" y="58" width="46" height="34" rx="6" fill="url(#deNavy)" />
//         {/* Wallet Flap / Trim */}
//         <path d="M52 64 H98" stroke="#334155" strokeWidth="1.5" />
//         {/* Golden Clasp */}
//         <path d="M84 70 H98 V80 H84 C81.5 80 79.5 78 79.5 75 C79.5 72 81.5 70 84 70 Z" fill="url(#deNavy)" stroke="#334155" strokeWidth="1" />
//         <circle cx="85" cy="75" r="2.2" fill="url(#deGold)" />
//       </g>

//       {/* Golden Coin in Foreground */}
//       <g filter="url(#deShadow)">
//         <circle cx="34" cy="80" r="12" fill="url(#deGold)" stroke="#B45309" strokeWidth="1" />
//         <circle cx="34" cy="80" r="9.5" stroke="#FDE68A" strokeWidth="1" strokeDasharray="2 2" fill="none" />
//         <text
//           x="34"
//           y="85"
//           textAnchor="middle"
//           fontSize="11"
//           fontWeight="900"
//           fill="#78350F"
//           fontFamily="monospace"
//         >
//           $
//         </text>
//       </g>
//     </svg>
//   );
// }

// // 5. المحفظة (محفظة جلدية كحلية فاخرة + بطاقة بنكية بارزة + عملات ذهبية)
// export function WalletCardsIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="wNavy" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0B1A2F" />
//         </linearGradient>
//         <linearGradient id="wGold" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#FBBF24" />
//           <stop offset="1" stopColor="#D97706" />
//         </linearGradient>
//         <linearGradient id="wCard" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#334155" />
//           <stop offset="1" stopColor="#0F172A" />
//         </linearGradient>
//         <filter id="wShadow" x="-10%" y="-10%" width="125%" height="130%">
//           <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.16" />
//         </filter>
//       </defs>

//       {/* Credit Card emerging from wallet */}
//       <g filter="url(#wShadow)">
//         <rect
//           x="34"
//           y="28"
//           width="48"
//           height="32"
//           rx="4"
//           fill="url(#wCard)"
//           transform="rotate(-8 34 28)"
//         />
//         {/* Card Gold Chip */}
//         <rect
//           x="44"
//           y="35"
//           width="8"
//           height="6"
//           rx="1"
//           fill="url(#wGold)"
//           transform="rotate(-8 44 35)"
//         />
//         {/* Card Magnetic Stripe or Emboss */}
//         <line x1="36" y1="48" x2="68" y2="44" stroke="#64748B" strokeWidth="2" strokeDasharray="3 2" />
//       </g>

//       {/* Main Luxury Navy Wallet */}
//       <g filter="url(#wShadow)">
//         {/* Wallet Body */}
//         <rect x="22" y="48" width="76" height="48" rx="8" fill="url(#wNavy)" />

//         {/* Stitching effect around edge */}
//         <rect
//           x="25"
//           y="51"
//           width="70"
//           height="42"
//           rx="6"
//           fill="none"
//           stroke="#38BDF8"
//           strokeOpacity="0.25"
//           strokeWidth="1"
//           strokeDasharray="3 2"
//         />

//         {/* Horizontal Seam */}
//         <line x1="22" y1="60" x2="98" y2="60" stroke="#0B132B" strokeWidth="1.5" />

//         {/* Wallet Center Strap / Lock */}
//         <path
//           d="M74 65 H98 V79 H74 C70.5 79 68 76.5 68 72 C68 67.5 70.5 65 74 65 Z"
//           fill="#0B1E36"
//           stroke="#1E3A5F"
//           strokeWidth="1.5"
//         />
//         {/* Gold Clasp Button */}
//         <circle cx="75" cy="72" r="3.2" fill="url(#wGold)" />
//         <circle cx="75" cy="72" r="1.5" fill="#78350F" />
//       </g>

//       {/* Shiny Gold Coin at bottom left */}
//       <g filter="url(#wShadow)">
//         <circle cx="28" cy="84" r="13" fill="url(#wGold)" stroke="#B45309" strokeWidth="1" />
//         <circle cx="28" cy="84" r="10.5" stroke="#FEF08A" strokeWidth="1" strokeDasharray="2 2" fill="none" />
//         <text
//           x="28"
//           y="90"
//           textAnchor="middle"
//           fontSize="13"
//           fontWeight="900"
//           fill="#78350F"
//           fontFamily="monospace"
//         >
//           $
//         </text>
//       </g>
//     </svg>
//   );
// }

// // 6. الحسابات الأسبوعية (التقويم المكتبي + الآلة الحاسبة الذكية وعلامة الصح)
// export function WeeklySettlementsIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="wsNavy" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0F172A" />
//         </linearGradient>
//         <linearGradient id="wsGold" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#F59E0B" />
//           <stop offset="1" stopColor="#B45309" />
//         </linearGradient>
//         <filter id="wsShadow" x="-10%" y="-10%" width="125%" height="130%">
//           <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
//         </filter>
//       </defs>

//       {/* Desk Calendar */}
//       <g filter="url(#wsShadow)">
//         {/* Calendar Body */}
//         <rect x="20" y="28" width="62" height="56" rx="8" fill="#FFFFFF" stroke="#0F2B48" strokeWidth="3" />
        
//         {/* Header Bar */}
//         <path d="M22 36 C22 31 26 29 31 29 H71 C76 29 80 31 80 36 V42 H22 Z" fill="url(#wsNavy)" />

//         {/* Ring Bindings */}
//         <rect x="32" y="22" width="5" height="12" rx="2.5" fill="#64748B" />
//         <rect x="52" y="22" width="5" height="12" rx="2.5" fill="#64748B" />
//         <rect x="68" y="22" width="5" height="12" rx="2.5" fill="#64748B" />

//         {/* Calendar Grid Matrix */}
//         <circle cx="34" cy="52" r="3" fill="#E2E8F0" />
//         <circle cx="48" cy="52" r="3" fill="#E2E8F0" />
//         <circle cx="62" cy="52" r="3" fill="#E2E8F0" />

//         {/* Highlighted Gold Settled Day Box */}
//         <rect x="30" y="62" width="12" height="11" rx="2.5" fill="url(#wsGold)" />
//         <path d="M33 67.5 L36 70.5 L40 65" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

//         <circle cx="52" cy="67.5" r="3" fill="#CBD5E1" />
//         <circle cx="66" cy="67.5" r="3" fill="#CBD5E1" />
//       </g>

//       {/* Digital Calculator in Foreground */}
//       <g filter="url(#wsShadow)">
//         {/* Calculator Body */}
//         <rect x="62" y="52" width="38" height="48" rx="7" fill="url(#wsNavy)" stroke="#334155" strokeWidth="1.5" />

//         {/* LCD Screen */}
//         <rect x="68" y="58" width="26" height="10" rx="2.5" fill="#0B132B" />
//         <text
//           x="90"
//           y="66"
//           textAnchor="end"
//           fontSize="7"
//           fontWeight="bold"
//           fill="#38BDF8"
//           fontFamily="monospace"
//         >
//           9,450
//         </text>

//         {/* Keypad Buttons */}
//         <rect x="68" y="73" width="6" height="5" rx="1" fill="#475569" />
//         <rect x="78" y="73" width="6" height="5" rx="1" fill="#475569" />
//         <rect x="88" y="73" width="6" height="5" rx="1" fill="#475569" />

//         <rect x="68" y="82" width="6" height="5" rx="1" fill="#475569" />
//         <rect x="78" y="82" width="6" height="5" rx="1" fill="#475569" />
//         <rect x="88" y="82" width="6" height="5" rx="1" fill="url(#wsGold)" />
//       </g>

//       {/* Settled Golden Check Badge */}
//       <g filter="url(#wsShadow)">
//         <circle cx="98" cy="88" r="9" fill="url(#wsGold)" stroke="#B45309" strokeWidth="1" />
//         <path d="M94 88 L97 91 L103 85" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
//       </g>
//     </svg>
//   );
// }

// // 7. الفنادق (فندق 5 نجوم فاخر بالأشجار والشرفة والوسم الذهبي)
// export function HotelsBuildingIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="hNavy" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0B1A2F" />
//         </linearGradient>
//         <linearGradient id="hGold" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#F59E0B" />
//           <stop offset="1" stopColor="#B45309" />
//         </linearGradient>
//         <filter id="hShadow" x="-10%" y="-10%" width="125%" height="130%">
//           <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
//         </filter>
//       </defs>

//       {/* Palm Trees in Background */}
//       {/* Left Palm */}
//       <path d="M22 82 Q25 65 29 60" stroke="#0F2B48" strokeWidth="2.5" strokeLinecap="round" />
//       <path d="M29 60 Q22 55 17 62" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />
//       <path d="M29 60 Q30 50 25 48" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />
//       <path d="M29 60 Q36 56 38 62" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />

//       {/* Right Palm */}
//       <path d="M98 82 Q95 65 91 60" stroke="#0F2B48" strokeWidth="2.5" strokeLinecap="round" />
//       <path d="M91 60 Q98 55 103 62" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />
//       <path d="M91 60 Q90 50 95 48" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />
//       <path d="M91 60 Q84 56 82 62" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />

//       {/* Hotel Building */}
//       <g filter="url(#hShadow)">
//         {/* Ground Floor Base */}
//         <rect x="24" y="86" width="72" height="4" rx="1" fill="#334155" />

//         {/* Side Wings */}
//         <rect x="28" y="52" width="16" height="34" rx="2" fill="#E2E8F0" stroke="#0F2B48" strokeWidth="2" />
//         <rect x="76" y="52" width="16" height="34" rx="2" fill="#E2E8F0" stroke="#0F2B48" strokeWidth="2" />

//         {/* Wing Windows */}
//         <rect x="33" y="58" width="6" height="6" rx="1" fill="#1E3A5F" />
//         <rect x="33" y="68" width="6" height="6" rx="1" fill="#1E3A5F" />
//         <rect x="81" y="58" width="6" height="6" rx="1" fill="#1E3A5F" />
//         <rect x="81" y="68" width="6" height="6" rx="1" fill="#1E3A5F" />

//         {/* Main Central Tower */}
//         <rect x="42" y="38" width="36" height="48" rx="2" fill="#FFFFFF" stroke="#0F2B48" strokeWidth="2.5" />

//         {/* Windows on Central Tower */}
//         <rect x="48" y="44" width="6" height="6" rx="1" fill="#1E3A5F" />
//         <rect x="57" y="44" width="6" height="6" rx="1" fill="#1E3A5F" />
//         <rect x="66" y="44" width="6" height="6" rx="1" fill="#1E3A5F" />

//         <rect x="48" y="55" width="6" height="6" rx="1" fill="#1E3A5F" />
//         <rect x="57" y="55" width="6" height="6" rx="1" fill="#1E3A5F" />
//         <rect x="66" y="55" width="6" height="6" rx="1" fill="#1E3A5F" />

//         {/* Grand Entrance Canopy */}
//         <path d="M47 70 L73 70 L76 75 L44 75 Z" fill="url(#hNavy)" />
//         {/* Revolving / Entrance Glass Door */}
//         <rect x="52" y="75" width="16" height="11" rx="1" fill="#0B1A2F" />
//         <line x1="60" y1="75" x2="60" y2="86" stroke="#F59E0B" strokeWidth="1.5" />
//       </g>

//       {/* 5 Golden Stars Header Banner */}
//       <g filter="url(#hShadow)">
//         <rect x="44" y="28" width="32" height="9" rx="3" fill="url(#hNavy)" />
//         {/* 5 Stars */}
//         <polygon points="48,32.5 49,34 51,34 49.5,35 50,36.5 48,35.5 46,36.5 46.5,35 45,34 47,34" fill="url(#hGold)" />
//         <polygon points="53,32.5 54,34 56,34 54.5,35 55,36.5 53,35.5 51,36.5 51.5,35 50,34 52,34" fill="url(#hGold)" />
//         <polygon points="60,31.5 61,33 63,33 61.5,34 62,35.5 60,34.5 58,35.5 58.5,34 57,33 59,33" fill="url(#hGold)" />
//         <polygon points="67,32.5 68,34 70,34 68.5,35 69,36.5 67,35.5 65,36.5 65.5,35 64,34 66,34" fill="url(#hGold)" />
//         <polygon points="72,32.5 73,34 75,34 73.5,35 74,36.5 72,35.5 70,36.5 70.5,35 69,34 71,34" fill="url(#hGold)" />
//       </g>

//       {/* Golden Hospitality / Bed Badge in Foreground */}
//       <g filter="url(#hShadow)">
//         <circle cx="88" cy="85" r="11" fill="url(#hGold)" stroke="#B45309" strokeWidth="1" />
//         {/* Bed Icon */}
//         <rect x="81" y="84" width="14" height="4" rx="1" fill="#FFFFFF" />
//         <rect x="81" y="80" width="4" height="4" rx="1" fill="#FFFFFF" />
//         <rect x="82" y="88" width="2" height="2" fill="#FFFFFF" />
//         <rect x="93" y="88" width="2" height="2" fill="#FFFFFF" />
//       </g>
//     </svg>
//   );
// }

// export function SystemReportsIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="repNavy" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0B1A2F" />
//         </linearGradient>
//         <linearGradient id="repGold" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#F59E0B" />
//           <stop offset="1" stopColor="#D97706" />
//         </linearGradient>
//         <filter id="repShadow" x="-10%" y="-10%" width="125%" height="130%">
//           <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
//         </filter>
//       </defs>

//       {/* Stacked Under Sheets */}
//       <rect
//         x="24"
//         y="26"
//         width="54"
//         height="68"
//         rx="6"
//         fill="#1E293B"
//         transform="rotate(-5 24 26)"
//       />
//       <rect
//         x="28"
//         y="24"
//         width="54"
//         height="68"
//         rx="6"
//         fill="#475569"
//         transform="rotate(-2 28 24)"
//       />

//       {/* Main Front White Report Document */}
//       <g filter="url(#repShadow)">
//         <rect x="32" y="22" width="56" height="72" rx="6" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />

//         {/* Top Header Lines */}
//         <line x1="40" y1="32" x2="62" y2="32" stroke="#0F2B48" strokeWidth="3" strokeLinecap="round" />
//         <line x1="40" y1="38" x2="52" y2="38" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />

//         {/* Bar Chart Section */}
//         <rect x="42" y="58" width="5" height="12" rx="1.5" fill="#94A3B8" />
//         <rect x="50" y="50" width="5" height="20" rx="1.5" fill="url(#repNavy)" />
//         <rect x="58" y="44" width="5" height="26" rx="1.5" fill="url(#repNavy)" />
//         <rect x="66" y="54" width="5" height="16" rx="1.5" fill="url(#repGold)" />
//         <line x1="39" y1="71" x2="74" y2="71" stroke="#E2E8F0" strokeWidth="1.5" />

//         {/* Circular Pie Chart */}
//         <g transform="translate(48, 80)">
//           <circle cx="0" cy="0" r="7" fill="url(#repNavy)" />
//           {/* Slice in Gold */}
//           <path d="M0 0 L0 -7 A7 7 0 0 1 6 3 Z" fill="url(#repGold)" />
//         </g>
//       </g>

//       {/* Analytics Magnifying Glass */}
//       <g filter="url(#repShadow)">
//         {/* Handle */}
//         <line
//           x1="86"
//           y1="82"
//           x2="102"
//           y2="98"
//           stroke="#0F2B48"
//           strokeWidth="6"
//           strokeLinecap="round"
//         />
//         <line
//           x1="87"
//           y1="83"
//           x2="99"
//           y2="95"
//           stroke="url(#repGold)"
//           strokeWidth="2.5"
//           strokeLinecap="round"
//         />

//         {/* Glass Rim */}
//         <circle cx="78" cy="74" r="14" fill="#FFFFFF" fillOpacity="0.3" stroke="url(#repGold)" strokeWidth="3.5" />
//         <circle cx="78" cy="74" r="11" stroke="#0F2B48" strokeWidth="1.5" fill="none" />
//         {/* Lens Light Reflection Glare */}
//         <path d="M72 68 Q75 66 79 66" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
//       </g>
//     </svg>
//   );
// }

// // 9. حساب البنزينة (محطة الوقود وطلمبة السولار والبنزين مع شاشة العداد والخرطوم)
// export function FuelStationGasIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="gasNavy" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0B1E36" />
//         </linearGradient>
//         <linearGradient id="gasGold" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#F59E0B" />
//           <stop offset="1" stopColor="#D97706" />
//         </linearGradient>
//         <linearGradient id="gasCanopy" x1="0" y1="0" x2="0" y2="1">
//           <stop stopColor="#0F2B48" />
//           <stop offset="1" stopColor="#08182B" />
//         </linearGradient>
//         <linearGradient id="gasScreen" x1="0" y1="0" x2="0" y2="1">
//           <stop stopColor="#064E3B" />
//           <stop offset="1" stopColor="#022C22" />
//         </linearGradient>
//         <filter id="gasShadow" x="-10%" y="-10%" width="120%" height="130%">
//           <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
//         </filter>
//       </defs>

//       {/* Gas Station Roof Canopy in Background */}
//       <g filter="url(#gasShadow)">
//         {/* Canopy Top */}
//         <path d="M16 26 L104 26 L98 34 L22 34 Z" fill="url(#gasCanopy)" />
//         <rect x="20" y="32" width="80" height="2.5" fill="url(#gasGold)" />
//         {/* Support Pillar */}
//         <rect x="25" y="34" width="6" height="58" fill="#334155" />
//       </g>

//       {/* Main Fuel Dispenser Pump */}
//       <g filter="url(#gasShadow)">
//         {/* Concrete island base */}
//         <rect x="36" y="90" width="56" height="8" rx="3" fill="#334155" />
//         <rect x="40" y="88" width="48" height="3" fill="#64748B" />

//         {/* Pump Body */}
//         <rect x="44" y="36" width="38" height="54" rx="4" fill="url(#gasNavy)" stroke="#0F2B48" strokeWidth="1" />

//         {/* Golden Crown / Brand Strip */}
//         <path d="M44 40 Q63 35 82 40 L82 44 L44 44 Z" fill="url(#gasGold)" />

//         {/* Digital Price & Liters Display Screen */}
//         <rect x="50" y="47" width="26" height="15" rx="2" fill="url(#gasScreen)" stroke="#10B981" strokeWidth="0.8" />
//         {/* Digital numbers simulation */}
//         <rect x="53" y="50" width="10" height="2" fill="#34D399" />
//         <rect x="53" y="54" width="14" height="2" fill="#6EE7B7" />
//         <rect x="53" y="58" width="8" height="1.5" fill="#A7F3D0" />

//         {/* Fuel nozzle holster dock */}
//         <rect x="40" y="52" width="4" height="10" rx="1.5" fill="#475569" />

//         {/* Lower Ventilation / Accent Grille */}
//         <rect x="52" y="68" width="22" height="14" rx="2" fill="#0F172A" />
//         <line x1="56" y1="72" x2="70" y2="72" stroke="url(#gasGold)" strokeWidth="1.5" strokeLinecap="round" />
//         <line x1="56" y1="75" x2="70" y2="75" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
//         <line x1="56" y1="78" x2="70" y2="78" stroke="#94A3B8" strokeWidth="1.2" strokeLinecap="round" />
//       </g>

//       {/* Fuel Hose and Nozzle */}
//       <g filter="url(#gasShadow)">
//         {/* Flexible Hanging Hose */}
//         <path
//           d="M42 62 C34 68 32 82 40 85 C42 86 44 85 45 83"
//           stroke="#0F172A"
//           strokeWidth="3.5"
//           strokeLinecap="round"
//           fill="none"
//         />
//         {/* Fuel Nozzle Handle */}
//         <path d="M37 54 L32 50 L34 45 L38 48 Z" fill="url(#gasGold)" />
//         <path d="M32 50 L26 44 L28 42 L34 48 Z" fill="#94A3B8" />
//       </g>

//       {/* Fuel Drop Badge in Top Corner */}
//       <g transform="translate(86, 50)" filter="url(#gasShadow)">
//         <circle cx="6" cy="6" r="10" fill="#FFFFFF" />
//         <circle cx="6" cy="6" r="8.5" fill="url(#gasGold)" />
//         {/* Drop icon */}
//         <path
//           d="M6 1 C6 1 2 6 2 8 C2 10.2 3.8 12 6 12 C8.2 12 10 10.2 10 8 C10 6 6 1 6 1 Z"
//           fill="#FFFFFF"
//         />
//       </g>
//     </svg>
//   );
// }

// // 10. تشغيل مارسيليا (حافلة وفان أسطول مارسيليا السياحي + خطوط الحركة والتشغيل الذهبية + درع العمليات)
// export function MarseilleOperationsIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="moNavy" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0B1E36" />
//         </linearGradient>
//         <linearGradient id="moGold" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#F59E0B" />
//           <stop offset="1" stopColor="#B45309" />
//         </linearGradient>
//         <linearGradient id="moGlass" x1="0" y1="0" x2="0" y2="1">
//           <stop stopColor="#38BDF8" stopOpacity="0.85" />
//           <stop offset="1" stopColor="#0284C7" stopOpacity="0.95" />
//         </linearGradient>
//         <filter id="moShadow" x="-10%" y="-10%" width="125%" height="130%">
//           <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
//         </filter>
//       </defs>

//       {/* Dynamic Operational Route Arcs in Background */}
//       <g opacity="0.85">
//         <path
//           d="M16 68 C30 42 70 34 104 54"
//           stroke="#E2E8F0"
//           strokeWidth="6"
//           strokeLinecap="round"
//         />
//         <path
//           d="M18 68 C32 44 70 36 102 54"
//           stroke="#F59E0B"
//           strokeWidth="1.8"
//           strokeDasharray="4 3"
//           strokeLinecap="round"
//         />
//       </g>

//       {/* Operations Crest / Star in Top Left */}
//       <g filter="url(#moShadow)">
//         <circle cx="28" cy="32" r="14" fill="url(#moNavy)" stroke="#0F2B48" strokeWidth="1" />
//         {/* Golden Marseille Emblem Compass/M Star */}
//         <polygon points="28,22 30.5,29.5 38,32 30.5,34.5 28,42 25.5,34.5 18,32 25.5,29.5" fill="url(#moGold)" />
//         <circle cx="28" cy="32" r="2.5" fill="#FFFFFF" />
//       </g>

//       {/* Modern Marseille Fleet Bus in Motion */}
//       <g filter="url(#moShadow)">
//         {/* Shadow */}
//         <ellipse cx="64" cy="98" rx="42" ry="4.5" fill="#0F172A" fillOpacity="0.2" />

//         {/* Bus Body */}
//         <path
//           d="M26 76 C26 71 31 64 42 63 L92 63 C101 63 106 68 108 74 L109 88 C109 91 107 93 103 93 L31 93 C27 93 26 90 26 86 Z"
//           fill="url(#moNavy)"
//         />

//         {/* Aerodynamic Roof Line */}
//         <path
//           d="M32 68 C36 65 42 64 47 64 L92 64 C99 64 103 67 106 72 L32 72 Z"
//           fill="#334155"
//         />

//         {/* Panoramic Side Windows */}
//         <rect x="42" y="68" width="11" height="8" rx="1.5" fill="url(#moGlass)" />
//         <rect x="56" y="68" width="11" height="8" rx="1.5" fill="url(#moGlass)" />
//         <rect x="70" y="68" width="11" height="8" rx="1.5" fill="url(#moGlass)" />
//         <rect x="84" y="68" width="11" height="8" rx="1.5" fill="url(#moGlass)" />

//         {/* Front Windshield */}
//         <path
//           d="M97 68 L104 69 C106 72 106 75 105 78 L97 78 Z"
//           fill="url(#moGlass)"
//         />

//         {/* Golden Dynamic Speed Wave */}
//         <path
//           d="M28 82 C48 82 72 80 106 82 L107 84 C72 83 48 85 28 85 Z"
//           fill="url(#moGold)"
//         />

//         {/* Marseille Travel Signature Fleet Text Tag */}
//         <rect x="44" y="87" width="30" height="3" rx="1" fill="#F8FAFC" fillOpacity="0.75" />

//         {/* Headlight */}
//         <circle cx="106" cy="88" r="2.2" fill="#FDE047" />

//         {/* Wheels */}
//         <circle cx="44" cy="93" r="6.5" fill="#0B132B" />
//         <circle cx="44" cy="93" r="3.5" fill="#CBD5E1" />
//         <circle cx="44" cy="93" r="1.5" fill="#0B132B" />

//         <circle cx="88" cy="93" r="6.5" fill="#0B132B" />
//         <circle cx="88" cy="93" r="3.5" fill="#CBD5E1" />
//         <circle cx="88" cy="93" r="1.5" fill="#0B132B" />
//       </g>

//       {/* Checkmark / Active Operation Badge in Top Right */}
//       <g filter="url(#moShadow)">
//         <circle cx="94" cy="34" r="12" fill="url(#moGold)" stroke="#B45309" strokeWidth="1" />
//         <circle cx="94" cy="34" r="9.5" stroke="#FEF08A" strokeWidth="1" strokeDasharray="2 2" fill="none" />
//         <path
//           d="M89 34 L93 38 L99 31"
//           stroke="#FFFFFF"
//           strokeWidth="2.5"
//           strokeLinecap="round"
//           strokeLinejoin="round"
//         />
//       </g>
//     </svg>
//   );
// }

// // 11. السائقين والسيارات (شارة السائق المحترف + عجلة القيادة + سيارة أسطول مارسيليا)
// export function DriversVehiclesIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="dvNavy" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0B1E36" />
//         </linearGradient>
//         <linearGradient id="dvGold" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#F59E0B" />
//           <stop offset="1" stopColor="#B45309" />
//         </linearGradient>
//         <linearGradient id="dvGlass" x1="0" y1="0" x2="0" y2="1">
//           <stop stopColor="#38BDF8" stopOpacity="0.85" />
//           <stop offset="1" stopColor="#0284C7" stopOpacity="0.95" />
//         </linearGradient>
//         <filter id="dvShadow" x="-10%" y="-10%" width="125%" height="130%">
//           <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
//         </filter>
//       </defs>

//       {/* Professional Driver Badge & Steering Wheel in Background */}
//       <g filter="url(#dvShadow)">
//         {/* Outer Circular Steering Wheel Ring */}
//         <circle cx="44" cy="42" r="24" stroke="#1E293B" strokeWidth="5" fill="none" />
//         {/* Inner Hub */}
//         <circle cx="44" cy="42" r="7.5" fill="url(#dvNavy)" stroke="#334155" strokeWidth="1.5" />
//         {/* Golden Emblem on Hub */}
//         <circle cx="44" cy="42" r="3" fill="url(#dvGold)" />
//         {/* Steering Spokes */}
//         <line x1="44" y1="18" x2="44" y2="34.5" stroke="#1E293B" strokeWidth="3.5" strokeLinecap="round" />
//         <line x1="23" y1="50" x2="37.5" y2="44.5" stroke="#1E293B" strokeWidth="3.5" strokeLinecap="round" />
//         <line x1="65" y1="50" x2="50.5" y2="44.5" stroke="#1E293B" strokeWidth="3.5" strokeLinecap="round" />
//       </g>

//       {/* Driver ID Badge / Captain Avatar in Top Right */}
//       <g filter="url(#dvShadow)">
//         <circle cx="86" cy="34" r="16" fill="url(#dvNavy)" stroke="#0F2B48" strokeWidth="1.5" />
//         {/* Golden Laurels / Ring */}
//         <circle cx="86" cy="34" r="13" stroke="url(#dvGold)" strokeWidth="1" strokeDasharray="3 2" fill="none" />
//         {/* Driver Head / Cap */}
//         <circle cx="86" cy="28" r="4.5" fill="#F8FAFC" />
//         <path d="M80 27 Q86 23 92 27 L92 28 Q86 26 80 28 Z" fill="url(#dvGold)" />
//         {/* Driver Shoulders */}
//         <path d="M78 43 C78 37 82 35 86 35 C90 35 94 37 94 43 Z" fill="#F8FAFC" />
//         {/* Tie / Uniform detail */}
//         <polygon points="86,36 84.5,41 86,43 87.5,41" fill="url(#dvGold)" />
//       </g>

//       {/* Modern Fleet Transport Vehicle in Foreground */}
//       <g filter="url(#dvShadow)">
//         {/* Shadow */}
//         <ellipse cx="62" cy="96" rx="42" ry="4.5" fill="#0F172A" fillOpacity="0.2" />

//         {/* Vehicle Body */}
//         <path
//           d="M22 80 C22 75 27 68 38 67 L88 67 C97 67 102 72 104 78 L105 88 C105 91 103 93 99 93 L27 93 C23 93 22 90 22 86 Z"
//           fill="url(#dvNavy)"
//         />

//         {/* Windows */}
//         <rect x="36" y="71" width="13" height="7.5" rx="1.5" fill="url(#dvGlass)" />
//         <rect x="52" y="71" width="13" height="7.5" rx="1.5" fill="url(#dvGlass)" />
//         <rect x="68" y="71" width="13" height="7.5" rx="1.5" fill="url(#dvGlass)" />
//         <path d="M84 71 L97 72 C99 75 99 77 98 78.5 L84 78.5 Z" fill="url(#dvGlass)" />

//         {/* Golden Side Accent Belt */}
//         <path d="M24 83 L101 83 L102 85 L24 85 Z" fill="url(#dvGold)" />

//         {/* Front Headlight */}
//         <circle cx="102" cy="87" r="2" fill="#FDE047" />

//         {/* Wheels */}
//         <circle cx="40" cy="92" r="6" fill="#0B132B" />
//         <circle cx="40" cy="92" r="3" fill="#CBD5E1" />
//         <circle cx="40" cy="92" r="1.5" fill="#0B132B" />

//         <circle cx="84" cy="92" r="6" fill="#0B132B" />
//         <circle cx="84" cy="92" r="3" fill="#CBD5E1" />
//         <circle cx="84" cy="92" r="1.5" fill="#0B132B" />
//       </g>
//     </svg>
//   );
// }

// // 12. سيارات الخارج (حسابات المقاولين وشيت الإكسيل + سيارات النقل السياحي الخارجية)
// export function ExternalCarsReportIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="ecNavy" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0B1E36" />
//         </linearGradient>
//         <linearGradient id="ecGold" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#F59E0B" />
//           <stop offset="1" stopColor="#B45309" />
//         </linearGradient>
//         <linearGradient id="ecDocGrad" x1="0" y1="0" x2="0" y2="1">
//           <stop stopColor="#FFFFFF" />
//           <stop offset="1" stopColor="#F1F5F9" />
//         </linearGradient>
//         <linearGradient id="ecGlass" x1="0" y1="0" x2="0" y2="1">
//           <stop stopColor="#38BDF8" stopOpacity="0.85" />
//           <stop offset="1" stopColor="#0284C7" stopOpacity="0.95" />
//         </linearGradient>
//         <filter id="ecShadow" x="-10%" y="-10%" width="125%" height="130%">
//           <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
//         </filter>
//       </defs>

//       {/* Spreadsheet / Calculation Sheet in Background */}
//       <g filter="url(#ecShadow)">
//         <rect x="22" y="16" width="76" height="58" rx="8" fill="url(#ecDocGrad)" stroke="#CBD5E1" strokeWidth="1.5" />
//         {/* Document Header Bar */}
//         <rect x="22" y="16" width="76" height="15" rx="8" fill="url(#ecNavy)" />
//         <rect x="22" y="27" width="76" height="4" fill="url(#ecNavy)" />
//         {/* Table Rows & Cells */}
//         <line x1="22" y1="41" x2="98" y2="41" stroke="#E2E8F0" strokeWidth="1" />
//         <line x1="22" y1="52" x2="98" y2="52" stroke="#E2E8F0" strokeWidth="1" />
//         <line x1="22" y1="63" x2="98" y2="63" stroke="#E2E8F0" strokeWidth="1" />
//         {/* Vertical Column Separators */}
//         <line x1="48" y1="31" x2="48" y2="74" stroke="#E2E8F0" strokeWidth="1" />
//         <line x1="72" y1="31" x2="72" y2="74" stroke="#E2E8F0" strokeWidth="1" />
//         {/* Cell Value Marks */}
//         <rect x="28" y="35" width="14" height="2.5" rx="1" fill="#94A3B8" />
//         <rect x="54" y="35" width="12" height="2.5" rx="1" fill="#94A3B8" />
//         <rect x="78" y="35" width="14" height="2.5" rx="1" fill="url(#ecGold)" />

//         <rect x="28" y="46" width="16" height="2.5" rx="1" fill="#94A3B8" />
//         <rect x="54" y="46" width="10" height="2.5" rx="1" fill="#94A3B8" />
//         <rect x="78" y="46" width="12" height="2.5" rx="1" fill="url(#ecGold)" />

//         <rect x="28" y="57" width="12" height="2.5" rx="1" fill="#94A3B8" />
//         <rect x="54" y="57" width="14" height="2.5" rx="1" fill="#94A3B8" />
//         <rect x="78" y="57" width="15" height="2.5" rx="1" fill="url(#ecGold)" />

//         {/* Golden Coin / Stamp on Top Right */}
//         <circle cx="86" cy="24" r="7" fill="url(#ecGold)" stroke="#B45309" strokeWidth="1" />
//         <text x="86" y="27" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontWeight="bold">E</text>
//       </g>

//       {/* External Transport Minibus / Van in Foreground */}
//       <g filter="url(#ecShadow)">
//         {/* Ground Shadow */}
//         <ellipse cx="60" cy="103" rx="46" ry="4.5" fill="#0F172A" fillOpacity="0.18" />

//         {/* Van Main Body */}
//         <path
//           d="M16 86 C16 80 20 73 30 72 L86 72 C96 72 101 77 103 84 L104 95 C104 98 102 100 98 100 L22 100 C18 100 16 98 16 93 Z"
//           fill="url(#ecNavy)"
//         />

//         {/* Windows */}
//         <rect x="28" y="76" width="15" height="8" rx="1.5" fill="url(#ecGlass)" />
//         <rect x="47" y="76" width="15" height="8" rx="1.5" fill="url(#ecGlass)" />
//         <rect x="66" y="76" width="15" height="8" rx="1.5" fill="url(#ecGlass)" />
//         <path d="M84 76 L96 77 C98 80 98 82 97 84 L84 84 Z" fill="url(#ecGlass)" />

//         {/* Golden Fleet Trim Stripe */}
//         <path d="M18 89 L100 89 L101 91 L18 91 Z" fill="url(#ecGold)" />

//         {/* Front Headlight */}
//         <circle cx="101" cy="94" r="2.2" fill="#FDE047" />

//         {/* Wheels */}
//         <circle cx="36" cy="99" r="6.5" fill="#0B132B" />
//         <circle cx="36" cy="99" r="3.2" fill="#CBD5E1" />
//         <circle cx="36" cy="99" r="1.5" fill="#0B132B" />

//         <circle cx="82" cy="99" r="6.5" fill="#0B132B" />
//         <circle cx="82" cy="99" r="3.2" fill="#CBD5E1" />
//         <circle cx="82" cy="99" r="1.5" fill="#0B132B" />
//       </g>
//     </svg>
//   );
// }

// // 13. حجز وتشغيل الطلاب (حافلة النقل الجامعي مع كشف الركاب والجدول اليومي)
// export function StudentDispatchIcon({ className = 'w-14 h-14', ...props }: IconProps) {
//   return (
//     <svg
//       viewBox="0 0 120 120"
//       fill="none"
//       xmlns="http://www.w3.org/2000/svg"
//       className={className}
//       {...props}
//     >
//       <defs>
//         <linearGradient id="sdNavy" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#1E3A5F" />
//           <stop offset="1" stopColor="#0B1E36" />
//         </linearGradient>
//         <linearGradient id="sdGold" x1="0" y1="0" x2="1" y2="1">
//           <stop stopColor="#F59E0B" />
//           <stop offset="1" stopColor="#D97706" />
//         </linearGradient>
//         <linearGradient id="sdGlass" x1="0" y1="0" x2="0" y2="1">
//           <stop stopColor="#38BDF8" stopOpacity="0.85" />
//           <stop offset="1" stopColor="#0284C7" stopOpacity="0.9" />
//         </linearGradient>
//         <filter id="sdShadow" x="-10%" y="-10%" width="120%" height="130%">
//           <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.14" />
//         </filter>
//       </defs>

//       {/* Background Student Attendance Clipboard */}
//       <g filter="url(#sdShadow)">
//         <rect x="42" y="16" width="58" height="74" rx="4" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
//         {/* Clip at top */}
//         <rect x="58" y="12" width="26" height="8" rx="2" fill="#475569" />
//         <circle cx="71" cy="16" r="2" fill="#FFFFFF" />

//         {/* Header bar on sheet */}
//         <rect x="48" y="26" width="32" height="4" rx="1" fill="url(#sdGold)" />
//         <rect x="83" y="26" width="12" height="4" rx="1" fill="#94A3B8" />

//         {/* Lines representing student names and tickmarks */}
//         <rect x="48" y="35" width="28" height="3" rx="1" fill="#334155" />
//         <circle cx="89" cy="36.5" r="2.5" fill="#10B981" />

//         <rect x="48" y="43" width="34" height="3" rx="1" fill="#64748B" />
//         <circle cx="89" cy="44.5" r="2.5" fill="#10B981" />

//         <rect x="48" y="51" width="30" height="3" rx="1" fill="#64748B" />
//         <circle cx="89" cy="52.5" r="2.5" fill="#10B981" />

//         <rect x="48" y="59" width="36" height="3" rx="1" fill="#94A3B8" />
//         <circle cx="89" cy="60.5" r="2.5" fill="#10B981" />
//       </g>

//       {/* University Fleet Bus in Foreground */}
//       <g filter="url(#sdShadow)">
//         {/* Ground shadow */}
//         <ellipse cx="50" cy="106" rx="38" ry="4" fill="#0F172A" fillOpacity="0.2" />

//         {/* Bus Body */}
//         <path
//           d="M12 68 C12 62 16 56 24 55 L72 55 C82 55 86 60 88 66 L89 96 C89 99 87 101 84 101 L18 101 C14 101 12 99 12 95 Z"
//           fill="url(#sdNavy)"
//         />

//         {/* Windows */}
//         <rect x="22" y="60" width="12" height="9" rx="1.5" fill="url(#sdGlass)" />
//         <rect x="37" y="60" width="12" height="9" rx="1.5" fill="url(#sdGlass)" />
//         <rect x="52" y="60" width="12" height="9" rx="1.5" fill="url(#sdGlass)" />
//         <path d="M67 60 L79 61 C81 64 81 66 80 69 L67 69 Z" fill="url(#sdGlass)" />

//         {/* Golden Trim Stripe */}
//         <path d="M12 75 L86 75 L87 78 L12 78 Z" fill="url(#sdGold)" />

//         {/* Bus Grill & Headlight */}
//         <circle cx="85.5" cy="88" r="2.5" fill="#FEF08A" />
//         <rect x="86" y="93" width="3" height="4" rx="1" fill="#E2E8F0" />

//         {/* Wheels */}
//         <circle cx="28" cy="101" r="7" fill="#0B132B" />
//         <circle cx="28" cy="101" r="3.5" fill="#CBD5E1" />
//         <circle cx="28" cy="101" r="1.5" fill="#0B132B" />

//         <circle cx="68" cy="101" r="7" fill="#0B132B" />
//         <circle cx="68" cy="101" r="3.5" fill="#CBD5E1" />
//         <circle cx="68" cy="101" r="1.5" fill="#0B132B" />
//       </g>
//     </svg>
//   );
// }




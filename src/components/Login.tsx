import { useState, useEffect, type FormEvent } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import MarsiliaLogo from './MarsiliaLogo';
import { vanLogin, marsiliaLogo } from '../assets/images';

interface LoginProps {
  onLoginSuccess: () => void;
}

export default function Login({ onLoginSuccess }: LoginProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Manager Director Mode (Eye icon entry)
  const [isManagerModalOpen, setIsManagerModalOpen] = useState(false);
  const [managerPin, setManagerPin] = useState('');
  const [showManagerPin, setShowManagerPin] = useState(false);
  const [managerPinError, setManagerPinError] = useState('');

  const closeManagerModal = () => {
    setIsManagerModalOpen(false);
    setManagerPin('');
    setManagerPinError('');
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isManagerModalOpen) {
        closeManagerModal();
      }
    };
    if (isManagerModalOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isManagerModalOpen]);

  const handleManagerSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (managerPin.trim() === '9856') {
      localStorage.setItem('marsilia_auth', 'true');
      localStorage.setItem('marsilia_user', 'manager');
      localStorage.setItem('marsilia_role', 'manager');
      try {
        localStorage.removeItem('marsilia_current_section');
      } catch {}
      onLoginSuccess();
    } else {
      setManagerPinError('الرمز السري غير صحيح، يرجى إدخال الرمز  الصحيح.');
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    setTimeout(() => {
      const u = username.trim().toLowerCase();
      const p = password.trim();
  
      if (
        (u === 'admin' && (p === 'ivx-9856'))
      ) {
        localStorage.setItem('marsilia_auth', 'true');
        localStorage.setItem('marsilia_user', 'admin');
        localStorage.setItem('marsilia_role', 'admin');
        try {
          localStorage.removeItem('marsilia_current_section');
        } catch {}
        onLoginSuccess();
      } else if (p === '9856' || (u === 'manager' && p === '9856')) {
        // Direct support for manager PIN in main form as well
        localStorage.setItem('marsilia_auth', 'true');
        localStorage.setItem('marsilia_user', 'manager');
        localStorage.setItem('marsilia_role', 'manager');
        try {
          localStorage.removeItem('marsilia_current_section');
        } catch {}
        onLoginSuccess();
      } else {
        setError('اسم المستخدم أو كلمة المرور غير صحيحة');
        setIsLoading(false);
      }
    }, 200);
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-slate-50 font-sans select-none" dir="rtl">
      {/* Right Side: Login Form (In RTL, this is on the right) */}
      <div className="w-full lg:w-[48%] xl:w-[45%] flex flex-col justify-between p-6 sm:p-10 lg:p-12 xl:p-16 bg-white z-10 relative">
        {/* Top-Left Eye Icon Button for Manager View Mode */}
        <div className="absolute top-5 left-5 sm:top-8 sm:left-8 z-20">
          <button
            type="button"
            onClick={() => {
              setIsManagerModalOpen(true);
              setManagerPin('');
              setManagerPinError('');
            }}
            className="w-9 h-9 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-slate-900 border border-slate-200 transition flex items-center justify-center cursor-pointer shadow-2xs"
            title="دخول الإدارة (للاطلاع فقط)"
            aria-label="دخول الإدارة للاطلاع فقط"
          >
            <Eye className="w-4 h-4 text-slate-600" />
          </button>
        </div>

        {/* Center Content */}
        <div className="w-full max-w-md mx-auto my-auto py-6">
          {/* Company Brand Header */}
          <div className="mb-8 flex flex-col items-center text-center">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white p-1 border-2 border-amber-500/30 overflow-hidden flex items-center justify-center shadow-md mb-3">
              <img
                src={marsiliaLogo}
                alt="Marseilia Travel Logo"
                className="w-full h-full object-cover rounded-full"
              />
            </div>

            {/* Company Brand Title */}
            <div className="flex flex-col items-center justify-center text-center" dir="ltr">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight leading-tight">
                MARSEILIA
              </span>
              <span className="text-xs sm:text-sm font-black text-[#ea8c16] tracking-[0.25em] uppercase -mt-0.5">
                TRAVEL
              </span>
            </div>
          </div>

          {error && (
            <div className="mb-6 p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-center gap-2.5 text-rose-700 text-xs font-medium">
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Username */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                اسم المستخدم
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                
                autoComplete="off"
                required
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#ea8c16] focus:bg-white focus:ring-4 focus:ring-[#ea8c16]/10 rounded-xl text-slate-800 text-sm font-medium transition outline-none"
                dir="ltr"
              />
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                كلمة المرور
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  required
                  className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#ea8c16] focus:bg-white focus:ring-4 focus:ring-[#ea8c16]/10 rounded-xl text-slate-800 text-sm font-medium transition outline-none"
                  dir="ltr"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 left-0 pl-3.5 pr-2 flex items-center text-slate-400 hover:text-slate-600 transition cursor-pointer"
                  title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-3 py-3.5 px-6 bg-[#ea8c16] hover:bg-[#d4740e] active:scale-[0.99] text-white font-bold text-sm rounded-xl transition-all duration-200 shadow-lg shadow-amber-600/25 flex items-center justify-center cursor-pointer disabled:opacity-60"
            >
              {isLoading ? (
                <div className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>جاري الدخول...</span>
                </div>
              ) : (
                <span>تسجيل الدخول</span>
              )}
            </button>
          </form>
        </div>



        {/* Footer */}
        <div className="pt-4 text-center text-xs text-slate-400 font-mono flex items-center justify-center gap-1" dir="ltr">
          <span>All Rights Reserved ©</span>
          <a
            href="https://wa.me/201094910238"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-slate-400 hover:text-[#ea8c16] hover:underline transition-colors cursor-pointer"
            title="WhatsApp: 01094910238"
          >
            eissaivx
          </a>
        </div>
      </div>

      {/* Left Side: Scenic Van Photo & Slogan */}
      <div className="hidden lg:flex lg:w-[52%] xl:w-[55%] relative overflow-hidden bg-slate-900">
        <img
          src={vanLogin}
          alt="Marseilla Travel Van"
          className="absolute inset-0 w-full h-full object-cover object-center"
          referrerPolicy="no-referrer"
        />

        {/* Gradient overlays for lighting & text contrast */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/75" />
        <div className="absolute inset-0 bg-amber-950/15 mix-blend-multiply" />

        {/* Content overlaid on the photo */}
        <div className="relative z-10 w-full h-full flex flex-col justify-between p-12 text-white">
          {/* Top Logo */}
          <div className="flex justify-start">
            <MarsiliaLogo variant="light" size="lg" alignTravel="start" />
          </div>

          {/* Center Callout */}
          <div className="my-auto max-w-lg pr-4 text-right">
            {/* <h2 className="text-4xl xl:text-5xl font-extrabold text-white leading-tight tracking-tight drop-shadow-md">
              رحلات آمنة ..
              <br />
              وخدمة أفضل
            </h2> */}
            {/* <div className="w-28 h-1.5 bg-[#ea8c16] rounded-full mt-4 shadow-sm" /> */}
            {/*  */}
          </div>

          {/* Bottom Contact Pill */}
          {/* <div className="flex items-center justify-between pt-6 border-t border-white/15 text-xs text-slate-200">
            <span className="font-semibold tracking-wide">Marseilla Travel</span>
            <div className="flex items-center gap-2" dir="ltr">
              <span className="font-medium tracking-wider">WhatsApp: 01094910238</span>
            </div>
          </div> */}
        </div>
      </div>

      {/* Manager Eye Mode Modal */}
      {isManagerModalOpen && (
        <div
          className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs select-none"
          dir="rtl"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              closeManagerModal();
            }
          }}
        >
          <div
            className="max-w-sm w-full bg-white rounded-2xl border border-slate-200 shadow-xl p-6 sm:p-7 space-y-5 text-center animate-in fade-in zoom-in-95 duration-150 relative"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close 'X' Button */}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                closeManagerModal();
              }}
              className="absolute top-3.5 left-3.5 z-30 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center transition cursor-pointer border border-slate-200"
              aria-label="إغلاق"
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Modal Header */}
            <div className="flex flex-col items-center justify-center gap-2 pt-1">
              <div className="w-14 h-14 rounded-full bg-white border border-slate-200 p-0.5 overflow-hidden flex items-center justify-center shadow-xs">
                <img
                  src={marsiliaLogo}
                  alt="Marseille Travel Logo"
                  className="w-full h-full object-cover rounded-full"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/icon.svg';
                  }}
                />
              </div>
              <span className="text-sm font-bold text-slate-800">
                مارسيليا تراڤيل
              </span>
             
            </div>

            {/* PIN Form */}
            <form onSubmit={handleManagerSubmit} className="space-y-4 text-right">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                   كلمة المرور
                </label>
                <div className="relative">
                  <input
                    type={showManagerPin ? 'text' : 'password'}
                    value={managerPin}
                    onChange={(e) => {
                      setManagerPin(e.target.value);
                      if (managerPinError) setManagerPinError('');
                    }}
                    autoFocus
                    placeholder="...."
                    dir="ltr"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono tracking-wider text-slate-900 bg-slate-50 outline-none transition focus:bg-white ${
                      managerPinError
                        ? 'border-rose-400 focus:border-rose-500 bg-rose-50/30'
                        : 'border-slate-200 focus:border-slate-800'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowManagerPin(!showManagerPin)}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                    tabIndex={-1}
                  >
                    {showManagerPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {managerPinError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs text-center font-medium">
                  {managerPinError}
                </div>
              )}

              {/* Action Button: Submit Only */}
              <div className="pt-1">
                <button
                  type="submit"
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer shadow-2xs"
                >
                  تسجيل الدخول
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}











// import { useState, type FormEvent } from 'react';
// import { Eye, EyeOff, X } from 'lucide-react';
// import MarsiliaLogo from './MarsiliaLogo';
// import { vanLogin, marsiliaLogo } from '../assets/images';

// interface LoginProps {
//   onLoginSuccess: () => void;
// }

// export default function Login({ onLoginSuccess }: LoginProps) {
//   const [username, setUsername] = useState('');
//   const [password, setPassword] = useState('');
//   const [showPassword, setShowPassword] = useState(false);
//   const [error, setError] = useState('');
//   const [isLoading, setIsLoading] = useState(false);

//   // Manager Director Mode (Eye icon entry)
//   const [isManagerModalOpen, setIsManagerModalOpen] = useState(false);
//   const [managerPin, setManagerPin] = useState('');
//   const [showManagerPin, setShowManagerPin] = useState(false);
//   const [managerPinError, setManagerPinError] = useState('');

//   const handleManagerSubmit = (e: FormEvent) => {
//     e.preventDefault();
//     if (managerPin.trim() === '9856') {
//       localStorage.setItem('marsilia_auth', 'true');
//       localStorage.setItem('marsilia_user', 'manager');
//       localStorage.setItem('marsilia_role', 'manager');
//       try {
//         localStorage.removeItem('marsilia_current_section');
//       } catch {}
//       onLoginSuccess();
//     } else {
//       setManagerPinError('الرمز السري غير صحيح، يرجى إدخال الرمز المخصص للمدير.');
//     }
//   };

//   const handleSubmit = (e: FormEvent) => {
//     e.preventDefault();
//     setError('');
//     setIsLoading(true);

//     setTimeout(() => {
//       const u = username.trim().toLowerCase();
//       const p = password.trim();
  
//       if (
//         (u === 'admin' && (p === 'ivx-9856'))
//       ) {
//         localStorage.setItem('marsilia_auth', 'true');
//         localStorage.setItem('marsilia_user', 'admin');
//         localStorage.setItem('marsilia_role', 'admin');
//         try {
//           localStorage.removeItem('marsilia_current_section');
//         } catch {}
//         onLoginSuccess();
//       } else if (p === '9856' || (u === 'manager' && p === '9856')) {
//         // Direct support for manager PIN in main form as well
//         localStorage.setItem('marsilia_auth', 'true');
//         localStorage.setItem('marsilia_user', 'manager');
//         localStorage.setItem('marsilia_role', 'manager');
//         try {
//           localStorage.removeItem('marsilia_current_section');
//         } catch {}
//         onLoginSuccess();
//       } else {
//         setError('اسم المستخدم أو كلمة المرور غير صحيحة');
//         setIsLoading(false);
//       }
//     }, 200);
//   };

//   return (
//     <div className="min-h-screen w-full flex flex-col lg:flex-row bg-slate-50 font-sans select-none" dir="rtl">
//       {/* Right Side: Login Form (In RTL, this is on the right) */}
//       <div className="w-full lg:w-[48%] xl:w-[45%] flex flex-col justify-between p-6 sm:p-10 lg:p-12 xl:p-16 bg-white z-10 relative">
//         {/* Top-Left Eye Icon Button for Manager View Mode */}
//         <div className="absolute top-5 left-5 sm:top-8 sm:left-8 z-20">
//           <button
//             type="button"
//             onClick={() => {
//               setIsManagerModalOpen(true);
//               setManagerPin('');
//               setManagerPinError('');
//             }}
//             className="w-9 h-9 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-slate-900 border border-slate-200 transition flex items-center justify-center cursor-pointer shadow-2xs"
//             title="دخول الإدارة (للاطلاع فقط)"
//             aria-label="دخول الإدارة للاطلاع فقط"
//           >
//             <Eye className="w-4 h-4 text-slate-600" />
//           </button>
//         </div>

//         {/* Center Content */}
//         <div className="w-full max-w-md mx-auto my-auto py-6">
//           {/* Company Brand Header */}
//           <div className="mb-8 flex flex-col items-center text-center">
//             <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white p-1 border-2 border-amber-500/30 overflow-hidden flex items-center justify-center shadow-md mb-3">
//               <img
//                 src={marsiliaLogo}
//                 alt="Marseilia Travel Logo"
//                 className="w-full h-full object-cover rounded-full"
//               />
//             </div>

//             {/* Company Brand Title */}
//             <div className="flex flex-col items-center justify-center text-center" dir="ltr">
//               <span className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight leading-tight">
//                 MARSEILIA
//               </span>
//               <span className="text-xs sm:text-sm font-black text-[#ea8c16] tracking-[0.25em] uppercase -mt-0.5">
//                 TRAVEL
//               </span>
//             </div>
//           </div>

//           {error && (
//             <div className="mb-6 p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-center gap-2.5 text-rose-700 text-xs font-medium">
//               <span>{error}</span>
//             </div>
//           )}

//           <form onSubmit={handleSubmit} className="space-y-4">
//             {/* Username */}
//             <div>
//               <label className="block text-xs font-bold text-slate-700 mb-1.5">
//                 اسم المستخدم
//               </label>
//               <input
//                 type="text"
//                 value={username}
//                 onChange={(e) => setUsername(e.target.value)}
                
//                 autoComplete="off"
//                 required
//                 className="w-full px-4 py-3 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#ea8c16] focus:bg-white focus:ring-4 focus:ring-[#ea8c16]/10 rounded-xl text-slate-800 text-sm font-medium transition outline-none"
//                 dir="ltr"
//               />
//             </div>

//             {/* Password */}
//             <div>
//               <label className="block text-xs font-bold text-slate-700 mb-1.5">
//                 كلمة المرور
//               </label>
//               <div className="relative">
//                 <input
//                   type={showPassword ? 'text' : 'password'}
//                   value={password}
//                   onChange={(e) => setPassword(e.target.value)}
//                   placeholder="••••••••"
//                   autoComplete="new-password"
//                   required
//                   className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#ea8c16] focus:bg-white focus:ring-4 focus:ring-[#ea8c16]/10 rounded-xl text-slate-800 text-sm font-medium transition outline-none"
//                   dir="ltr"
//                 />
//                 <button
//                   type="button"
//                   onClick={() => setShowPassword(!showPassword)}
//                   className="absolute inset-y-0 left-0 pl-3.5 pr-2 flex items-center text-slate-400 hover:text-slate-600 transition cursor-pointer"
//                   title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
//                   aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
//                 >
//                   {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
//                 </button>
//               </div>
//             </div>

//             {/* Submit Button */}
//             <button
//               type="submit"
//               disabled={isLoading}
//               className="w-full mt-3 py-3.5 px-6 bg-[#ea8c16] hover:bg-[#d4740e] active:scale-[0.99] text-white font-bold text-sm rounded-xl transition-all duration-200 shadow-lg shadow-amber-600/25 flex items-center justify-center cursor-pointer disabled:opacity-60"
//             >
//               {isLoading ? (
//                 <div className="flex items-center gap-2">
//                   <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
//                   <span>جاري الدخول...</span>
//                 </div>
//               ) : (
//                 <span>تسجيل الدخول</span>
//               )}
//             </button>
//           </form>
//         </div>

//         {/* Manager Eye Mode Modal (Matching Settings Passcode Screen Style) */}
//         {isManagerModalOpen && (
//           <div className="fixed inset-0 bg-slate-950/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs select-none" dir="rtl">
//             <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-6 sm:p-8 space-y-6 text-center animate-in fade-in duration-200 relative">
//               <button
//                 type="button"
//                 onClick={() => {
//                   setIsManagerModalOpen(false);
//                   setManagerPin('');
//                   setManagerPinError('');
//                 }}
//                 className="absolute top-4 left-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
//                 aria-label="إغلاق"
//               >
//                 <X className="w-4 h-4" />
//               </button>

//               <div className="flex flex-col items-center justify-center gap-2">
//                 <div className="w-16 h-16 rounded-full bg-[#ea8c16] shrink-0 shadow-xs flex items-center justify-center ring-2 ring-slate-200/90 overflow-hidden">
//                   <img
//                     src="/marsilia-logo.jpg"
//                     alt="Marseille Travel Logo"
//                     className="w-full h-full object-cover"
//                     onError={(e) => {
//                       (e.target as HTMLImageElement).src = '/icon.svg';
//                     }}
//                   />
//                 </div>
//                 <div className="flex flex-col items-center leading-none mt-0.5">
//                   <span className="text-sm font-black tracking-wider text-slate-900" style={{ fontFamily: 'system-ui, -apple-system, sans-serif' }}>
//                     MARSEILLA
//                   </span>
//                   <span className="text-[9px] font-extrabold tracking-[0.28em] text-[#ea8c16] uppercase mt-0.5">
//                     TRAVEL
//                   </span>
//                 </div>
//                 <div className="mt-1 px-3 py-1 bg-slate-100 rounded-full text-xs font-bold text-slate-700">
//                   <span>دخول الإدارة (للاطلاع على البيانات)</span>
//                 </div>
//               </div>

//               <form onSubmit={handleManagerSubmit} className="space-y-4 text-right">
//                 <div>
//                   <label className="block text-xs font-bold text-slate-700 mb-1.5">
//                     الرمز السري للإدارة
//                   </label>
//                   <div className="relative">
//                     <input
//                       type={showManagerPin ? 'text' : 'password'}
//                       value={managerPin}
//                       onChange={(e) => {
//                         setManagerPin(e.target.value);
//                         if (managerPinError) setManagerPinError('');
//                       }}
//                       autoFocus
//                       placeholder="أدخل الرمز السري"
//                       dir="ltr"
//                       className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono tracking-wider text-slate-900 bg-slate-50/50 outline-none transition focus:bg-white ${
//                         managerPinError
//                           ? 'border-rose-400 focus:border-rose-500 bg-rose-50/30'
//                           : 'border-slate-300 focus:border-slate-800'
//                       }`}
//                     />
//                     <button
//                       type="button"
//                       onClick={() => setShowManagerPin(!showManagerPin)}
//                       className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
//                       tabIndex={-1}
//                     >
//                       {showManagerPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
//                     </button>
//                   </div>
//                 </div>

//                 {managerPinError && (
//                   <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs text-center font-medium animate-in fade-in">
//                     {managerPinError}
//                   </div>
//                 )}

//                 <button
//                   type="submit"
//                   className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-900 active:bg-slate-950 text-white rounded-xl text-xs sm:text-sm font-bold transition shadow-2xs cursor-pointer"
//                 >
//                   تسجيل الدخول
//                 </button>
//               </form>
//             </div>
//           </div>
//         )}

//         {/* Footer */}
//         <div className="pt-4 text-center text-xs text-slate-400 font-mono flex items-center justify-center gap-1" dir="ltr">
//           <span>All Rights Reserved ©</span>
//           <a
//             href="https://wa.me/201094910238"
//             target="_blank"
//             rel="noopener noreferrer"
//             className="font-semibold text-slate-400 hover:text-[#ea8c16] hover:underline transition-colors cursor-pointer"
//             title="WhatsApp: 01094910238"
//           >
//             eissaivx
//           </a>
//         </div>
//       </div>

//       {/* Left Side: Scenic Van Photo & Slogan */}
//       <div className="hidden lg:flex lg:w-[52%] xl:w-[55%] relative overflow-hidden bg-slate-900">
//         <img
//           src={vanLogin}
//           alt="Marseilla Travel Van"
//           className="absolute inset-0 w-full h-full object-cover object-center"
//           referrerPolicy="no-referrer"
//         />

//         {/* Gradient overlays for lighting & text contrast */}
//         <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/75" />
//         <div className="absolute inset-0 bg-amber-950/15 mix-blend-multiply" />

//         {/* Content overlaid on the photo */}
//         <div className="relative z-10 w-full h-full flex flex-col justify-between p-12 text-white">
//           {/* Top Logo */}
//           <div className="flex justify-start">
//             <MarsiliaLogo variant="light" size="lg" alignTravel="start" />
//           </div>

//           {/* Center Callout */}
//           <div className="my-auto max-w-lg pr-4 text-right">
//             {/* <h2 className="text-4xl xl:text-5xl font-extrabold text-white leading-tight tracking-tight drop-shadow-md">
//               رحلات آمنة ..
//               <br />
//               وخدمة أفضل
//             </h2> */}
//             {/* <div className="w-28 h-1.5 bg-[#ea8c16] rounded-full mt-4 shadow-sm" /> */}
//             {/*  */}
//           </div>

//           {/* Bottom Contact Pill */}
//           {/* <div className="flex items-center justify-between pt-6 border-t border-white/15 text-xs text-slate-200">
//             <span className="font-semibold tracking-wide">Marseilla Travel</span>
//             <div className="flex items-center gap-2" dir="ltr">
//               <span className="font-medium tracking-wider">WhatsApp: 01094910238</span>
//             </div>
//           </div> */}
//         </div>
//       </div>
//     </div>
//   );
// }

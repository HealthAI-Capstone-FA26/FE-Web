import { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Header } from '../components/layout/Header';
import { Footer } from '../components/layout/Footer';
import {
  Search,
  ArrowUpRight,
  MapPin,
  Droplets,
  HeartPulse,
  AudioWaveform,
  ScanLine,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

/*
 * Trang "Dịch vụ cận lâm sàng": chỉ hiển thị 4 phòng theo seed 05-diagnostic-room.seed.ts
 * (BLOOD-LAB, ECG-ROOM, ECHO-ROOM, XRAY-ROOM).
 * Giữ nguyên ngôn ngữ thiết kế cũ: canvas #FAF9F6, xanh #0b3c8f, thẻ double-bezel.
 */

interface DiagnosticRoom {
  code: string;
  name: string;
  modality: 'blood_test' | 'ecg' | 'echo' | 'xray';
  location: string;
  desc: string;
  highlight: string;
  icon: LucideIcon;
  slug: string;
  hasAI?: boolean;
}

const diagnosticRooms: DiagnosticRoom[] = [
  {
    code: 'BLOOD-LAB',
    name: 'Phòng Xét nghiệm Máu',
    modality: 'blood_test',
    location: 'Tầng 1 - Khu Xét nghiệm - Phòng 105',
    desc: 'Thực hiện các xét nghiệm máu phục vụ chẩn đoán và theo dõi bệnh lý tim mạch như men tim, mỡ máu, đường huyết, chức năng thận và công thức máu.',
    highlight: 'Xét nghiệm máu tim mạch',
    icon: Droplets,
    slug: 'xet-nghiem-mau',
  },
  {
    code: 'ECG-ROOM',
    name: 'Phòng Điện tâm đồ (ECG)',
    modality: 'ecg',
    location: 'Tầng 2 - Khu Thăm dò chức năng tim - Phòng 201',
    desc: 'Ghi điện tâm đồ để đánh giá nhịp tim và hoạt động điện của tim, giúp phát hiện sớm các rối loạn nhịp và dấu hiệu thiếu máu cơ tim.',
    highlight: 'Có phân tích bất thường bằng AI',
    icon: HeartPulse,
    slug: 'dien-tam-do',
    hasAI: true,
  },
  {
    code: 'ECHO-ROOM',
    name: 'Phòng Siêu âm tim',
    modality: 'echo',
    location: 'Tầng 2 - Khu Thăm dò chức năng tim - Phòng 202',
    desc: 'Siêu âm tim để quan sát cấu trúc tim, van tim và khả năng bơm máu của tim, hỗ trợ chẩn đoán hẹp hở van và suy tim.',
    highlight: 'Đánh giá cấu trúc và chức năng tim',
    icon: AudioWaveform,
    slug: 'sieu-am-tim',
  },
  {
    code: 'XRAY-ROOM',
    name: 'Phòng X-quang ngực',
    modality: 'xray',
    location: 'Tầng 1 - Khu Chẩn đoán hình ảnh - Phòng 108',
    desc: 'Chụp X-quang ngực để đánh giá bóng tim, mạch máu lớn và phổi, hỗ trợ bác sĩ phát hiện các dấu hiệu liên quan đến tim mạch.',
    highlight: 'Chụp X-quang ngực thẳng',
    icon: ScanLine,
    slug: 'x-quang-nguc',
  },
];

const insurancePartners = [
  { name: 'Bảo hiểm Bảo Việt', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-bhdbv-e1760583019785.png' },
  { name: 'Pacific Cross', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-pacific-cross.png' },
  { name: 'Generali', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-generali.png' },
  { name: 'Dai-ichi Life', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-dai-ichi-life.png' },
  { name: 'Bảo Minh', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-bao-minh.png' },
  { name: 'Azinsu', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-azinsu.png' },
  { name: 'GIC', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-gic.png' },
  { name: 'Bảo hiểm BIC', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-bao-hiem-bic.png' },
  { name: 'Papaya', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-papaya.png' },
  { name: 'MIC', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-mic.png' },
  { name: 'Euro Center', logo: 'https://tamanhhospital.vn/wp-content/uploads/2026/08/Euro-Center.png' },
  { name: 'PTI', logo: 'https://tamanhhospital.vn/wp-content/uploads/2026/08/Logo-PTI.png' },
  { name: 'AIA', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-aia.png' },
  { name: 'VietinBank Insurance', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-vietinbank.png' },
  { name: 'PJICO', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-pjico.png' },
  { name: 'Insmart', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/lo-go-insmart.png' },
  { name: 'Fullerton Health', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-fullerton.png' },
  { name: 'ATACC', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-atacc.png' },
  { name: 'Assurance', logo: 'https://tamanhhospital.vn/wp-content/uploads/2025/10/logo-assurance.png' },
];

export const SpecialtyPage = () => {
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const filteredRooms = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return diagnosticRooms;
    return diagnosticRooms.filter(
      (room) =>
        room.name.toLowerCase().includes(q) ||
        room.desc.toLowerCase().includes(q) ||
        room.code.toLowerCase().includes(q) ||
        room.location.toLowerCase().includes(q)
    );
  }, [searchTerm]);

  return (
    <div className="min-h-screen bg-[#FAF9F6] flex flex-col font-sans selection:bg-blue-100 selection:text-blue-900 overflow-x-hidden">
      <Header />

      {/* Hero */}
      <section className="relative pt-16 pb-12 lg:pt-20 lg:pb-16 bg-gradient-to-b from-blue-50/30 to-transparent">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 relative z-10">
          <div className="text-center max-w-3xl mx-auto">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#0b3c8f] mb-3 block">
              Cận lâm sàng tim mạch
            </span>

            <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-[#0d2a5c] uppercase tracking-tight leading-[1.05] mb-6">
              Dịch vụ xét nghiệm
            </h1>

            <p className="text-slate-500 text-sm md:text-base leading-relaxed max-w-[65ch] mx-auto mb-8 font-sans">
              Bốn phòng cận lâm sàng phục vụ chẩn đoán tim mạch: xét nghiệm máu, điện tâm đồ, siêu âm tim và X-quang ngực.
            </p>

            {/* Search */}
            <div className="relative max-w-xl mx-auto">
              <div className="absolute inset-0 bg-[#0b3c8f]/5 rounded-full blur-md opacity-50"></div>
              <div className="relative flex items-center bg-white border border-slate-200 shadow-sm rounded-full px-5 py-3.5 focus-within:border-[#0b3c8f] focus-within:ring-2 focus-within:ring-[#0b3c8f]/10 transition-all duration-300">
                <Search className="w-5 h-5 text-slate-400 mr-3" strokeWidth={1.5} />
                <input
                  type="text"
                  placeholder="Tìm phòng hoặc dịch vụ..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full text-sm text-slate-800 placeholder-slate-400 bg-transparent border-none outline-none focus:ring-0"
                />
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm('')}
                    className="text-slate-400 hover:text-slate-600 text-xs font-semibold px-2"
                  >
                    Xóa
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4 phòng cận lâm sàng */}
      <main className="flex-grow pb-24 max-w-7xl mx-auto px-6 lg:px-8 w-full">
        <AnimatePresence mode="wait">
          {filteredRooms.length > 0 ? (
            <motion.div
              key={searchTerm}
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -24 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8"
            >
              {filteredRooms.map((room) => {
                const Icon = room.icon;
                return (
                  <div key={room.code} className="group flex flex-col h-full">
                    {/* Outer shell */}
                    <div className="h-full bg-slate-100/50 hover:bg-[#0b3c8f]/5 border border-slate-200/50 p-2.5 rounded-[2rem] transition-colors duration-500 flex flex-col">
                      {/* Inner core */}
                      <div className="h-full bg-white p-6 md:p-8 rounded-[calc(2rem-0.625rem)] shadow-sm border border-slate-200/10 flex flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between mb-6 gap-4">
                            <div className="w-14 h-14 bg-slate-50 rounded-2xl flex items-center justify-center border border-slate-100 group-hover:scale-105 group-hover:border-blue-100 transition-all duration-300 shrink-0">
                              <Icon className="w-7 h-7 text-[#0b3c8f]" strokeWidth={1.5} />
                            </div>

                            <span className="text-[11px] font-semibold text-slate-400 tracking-wider">
                              {room.code}
                            </span>
                          </div>

                          <h3 className="text-lg md:text-xl font-bold text-[#0d2a5c] tracking-tight leading-snug mb-3 group-hover:text-[#0b3c8f] transition-colors">
                            {room.name}
                          </h3>

                          <p className="text-slate-500 text-xs md:text-sm leading-relaxed mb-6 font-sans">
                            {room.desc}
                          </p>
                        </div>

                        <div>
                          <div className="h-px bg-slate-100 mb-5" />

                          <div className="flex items-center gap-2 mb-3 text-xs">
                            {room.hasAI ? (
                              <Sparkles className="w-3.5 h-3.5 text-blue-600 shrink-0" strokeWidth={1.5} />
                            ) : (
                              <ScanLine className="w-3.5 h-3.5 text-blue-600 shrink-0" strokeWidth={1.5} />
                            )}
                            <span className="font-semibold text-slate-700">{room.highlight}</span>
                          </div>

                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.5} />
                            <span>{room.location}</span>
                          </div>

                          <div className="mt-6 flex justify-end">
                            <a
                              href={room.slug}
                              onClick={(e) => e.preventDefault()} // Mock route
                              className="relative inline-flex items-center gap-3 rounded-full bg-gradient-to-r from-slate-900 to-slate-800 text-white font-bold text-[10px] uppercase tracking-wider pl-4 pr-1.5 py-1.5 hover:from-[#0b3c8f] hover:to-[#0d2a5c] transition-all duration-300 group active:scale-[0.98] shadow-sm cursor-pointer"
                            >
                              <span>Xem dịch vụ</span>
                              <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center group-hover:translate-x-0.5 group-hover:-translate-y-[0.5px] transition-transform duration-300">
                                <ArrowUpRight className="w-3 h-3 text-white" strokeWidth={2} />
                              </div>
                            </a>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-center py-20 bg-white border border-slate-200/50 rounded-2xl p-8"
            >
              <h4 className="text-lg font-bold text-slate-700 uppercase mb-2">Không tìm thấy dịch vụ</h4>
              <p className="text-slate-500 text-xs max-w-md mx-auto leading-relaxed">
                Không có phòng nào khớp với &ldquo;{searchTerm}&rdquo;. Hãy thử từ khóa khác, ví dụ &ldquo;siêu âm&rdquo; hoặc &ldquo;điện tâm đồ&rdquo;.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Insurance Partners */}
      <section className="bg-slate-50 py-20 border-t border-slate-200/50">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400 mb-2.5 block">
              Bảo lãnh viện phí trực tiếp
            </span>
            <h2 className="text-2xl md:text-3xl font-bold text-[#0d2a5c] uppercase tracking-tight">
              Đối tác bảo hiểm liên kết
            </h2>
            <div className="h-0.5 w-12 bg-blue-600/30 mx-auto mt-4" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 gap-6 items-center justify-items-center">
            {insurancePartners.map((partner) => (
              <div
                key={partner.name}
                className="bg-white border border-slate-200/40 p-4 rounded-xl shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex items-center justify-center w-full aspect-[16/9] hover:border-slate-300 hover:shadow-md transition-all duration-300 group"
              >
                <img
                  src={partner.logo}
                  alt={partner.name}
                  title={partner.name}
                  className="max-h-10 w-full object-contain filter grayscale opacity-60 group-hover:grayscale-0 group-hover:opacity-100 transition-all duration-300 select-none"
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

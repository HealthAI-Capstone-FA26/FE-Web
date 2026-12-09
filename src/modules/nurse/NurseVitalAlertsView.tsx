import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Table,
  RefreshCw,
  Search,
  Filter,
  RotateCcw,
  ExternalLink,
  AlertCircle,
  BookOpen,
} from 'lucide-react';
import {
  vitalService,
  type VitalSignThresholdItem,
} from '../../services/vital/vital.service';

type GenderFilter = 'all' | 'male' | 'female' | 'common';

interface AgePreset {
  id: string;
  label: string;
  min: number | '';
  max: number | '';
}

const AGE_PRESETS: AgePreset[] = [
  { id: 'all', label: 'Tất cả độ tuổi', min: '', max: '' },
  { id: 'infant', label: 'Dưới 1 tuổi', min: 0, max: 0 },
  { id: 'toddler', label: '1 - 5 tuổi', min: 1, max: 5 },
  { id: 'child', label: '6 - 12 tuổi', min: 6, max: 12 },
  { id: 'teen', label: '13 - 17 tuổi', min: 13, max: 17 },
  { id: 'adult', label: '18 - 59 tuổi', min: 18, max: 59 },
  { id: 'senior', label: 'Từ 60 tuổi trở lên', min: 60, max: '' },
];

const formatAgeRange = (ageMin: number | null, ageMax: number | null): string => {
  if (ageMin === null && ageMax === null) return 'Mọi độ tuổi';
  if (ageMin !== null && ageMax !== null) {
    if (ageMin === ageMax) return `${ageMin} tuổi`;
    return `${ageMin} - ${ageMax} tuổi`;
  }
  if (ageMin !== null) return `≥ ${ageMin} tuổi`;
  return `≤ ${ageMax} tuổi`;
};

const formatGenderBadge = (gender: string | null) => {
  if (gender === 'male') {
    return {
      label: 'Nam',
      className: 'bg-blue-50 text-blue-700 border-blue-200',
    };
  }
  if (gender === 'female') {
    return {
      label: 'Nữ',
      className: 'bg-pink-50 text-pink-700 border-pink-200',
    };
  }
  return {
    label: 'Chung',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  };
};

const extractSourceInfo = (sourceReference: string | null) => {
  if (!sourceReference) return { text: '—', url: '' };
  const urlMatch = sourceReference.match(/https?:\/\/[^\s)]+/);
  const url = urlMatch ? urlMatch[0] : '';
  const text = url
    ? sourceReference.replace(url, '').replace(/[()]/g, '').trim() || 'Tài liệu tham chiếu'
    : sourceReference;
  return { text, url };
};

export const NurseVitalAlertsView: React.FC = () => {
  const [thresholds, setThresholds] = useState<VitalSignThresholdItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Bộ lọc phía frontend
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItemCode, setSelectedItemCode] = useState<string>('all');
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('all');
  const [ageFrom, setAgeFrom] = useState<string>('');
  const [ageTo, setAgeTo] = useState<string>('');
  const [activePresetId, setActivePresetId] = useState<string>('all');

  const fetchThresholds = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);
      const data = await vitalService.getVitalThresholds();
      setThresholds(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể tải danh sách ngưỡng tham chiếu sinh hiệu.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchThresholds();
  }, [fetchThresholds]);

  // Danh sách chỉ số duy nhất để chọn nhanh trong dropdown
  const itemOptions = useMemo(() => {
    const map = new Map<string, { itemCode: string; itemName: string }>();
    thresholds.forEach((t) => {
      if (!map.has(t.itemCode)) {
        map.set(t.itemCode, { itemCode: t.itemCode, itemName: t.itemName });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.itemName.localeCompare(b.itemName, 'vi'));
  }, [thresholds]);

  const handleSelectPreset = (preset: AgePreset) => {
    setActivePresetId(preset.id);
    setAgeFrom(preset.min === '' ? '' : String(preset.min));
    setAgeTo(preset.max === '' ? '' : String(preset.max));
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedItemCode('all');
    setGenderFilter('all');
    setAgeFrom('');
    setAgeTo('');
    setActivePresetId('all');
  };

  const hasActiveFilter =
    searchQuery.trim() !== '' ||
    selectedItemCode !== 'all' ||
    genderFilter !== 'all' ||
    ageFrom !== '' ||
    ageTo !== '';

  // Lọc dữ liệu hoàn toàn ở frontend theo chỉ số, giới tính và khoảng độ tuổi
  const filteredThresholds = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const parsedFrom = ageFrom !== '' ? Number(ageFrom) : null;
    const parsedTo = ageTo !== '' ? Number(ageTo) : null;

    const filterMinAge =
      parsedFrom !== null && !Number.isNaN(parsedFrom) ? parsedFrom : null;
    const filterMaxAge =
      parsedTo !== null && !Number.isNaN(parsedTo) ? parsedTo : null;

    return thresholds.filter((row) => {
      // 1. Lọc theo từ khóa tên / mã chỉ số / nguồn tham chiếu
      if (query) {
        const haystack = [
          row.itemName,
          row.itemCode,
          row.loincCode || '',
          row.unit,
          row.sourceReference || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      // 2. Lọc theo chỉ số cụ thể
      if (selectedItemCode !== 'all' && row.itemCode !== selectedItemCode) {
        return false;
      }

      // 3. Lọc theo giới tính (nếu chọn Nam/Nữ thì vẫn giữ các ngưỡng áp dụng Chung)
      if (genderFilter === 'male' && row.gender !== null && row.gender !== 'male') {
        return false;
      }
      if (genderFilter === 'female' && row.gender !== null && row.gender !== 'female') {
        return false;
      }
      if (genderFilter === 'common' && row.gender !== null) {
        return false;
      }

      // 4. Lọc theo khoảng tuổi [filterMinAge, filterMaxAge] giao với [row.ageMin, row.ageMax]
      if (filterMinAge !== null || filterMaxAge !== null) {
        const effFilterMin = filterMinAge ?? 0;
        const effFilterMax = filterMaxAge ?? 200;
        const effRowMin = row.ageMin ?? 0;
        const effRowMax = row.ageMax ?? 200;

        // Hai khoảng [effFilterMin, effFilterMax] và [effRowMin, effRowMax] giao nhau
        if (effRowMax < effFilterMin || effRowMin > effFilterMax) {
          return false;
        }
      }

      return true;
    });
  }, [thresholds, searchQuery, selectedItemCode, genderFilter, ageFrom, ageTo]);

  return (
    <div className="space-y-5 pb-12">
      {/* Header Banner */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200/90 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Bảng Tra Cứu Ngưỡng Tham Chiếu Sinh Hiệu
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tra cứu nhanh khoảng giá trị bình thường chuẩn y tế và lọc trực tiếp theo độ tuổi,
              giới tính, hoặc tên chỉ số.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchThresholds}
          disabled={isLoading}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Bộ lọc theo chỉ số, độ tuổi, giới tính */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200/90 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800 uppercase tracking-wider">
            <Filter className="w-4 h-4 text-blue-600" />
            <span>Bộ Lọc Tra Cứu</span>
          </div>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Đặt lại bộ lọc</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          {/* Tìm kiếm từ khóa */}
          <div className="md:col-span-4 space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Tìm kiếm chỉ số / nguồn chuẩn
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="VD: Nhịp tim, SBP, SpO2, NEWS2..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:border-blue-600 bg-white"
              />
            </div>
          </div>

          {/* Chọn chỉ số */}
          <div className="md:col-span-3 space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">Chỉ số sinh hiệu</label>
            <select
              value={selectedItemCode}
              onChange={(e) => setSelectedItemCode(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-blue-600 bg-white"
            >
              <option value="all">Tất cả chỉ số ({itemOptions.length})</option>
              {itemOptions.map((opt) => (
                <option key={opt.itemCode} value={opt.itemCode}>
                  {opt.itemName} ({opt.itemCode})
                </option>
              ))}
            </select>
          </div>

          {/* Giới tính */}
          <div className="md:col-span-2 space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">Giới tính</label>
            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value as GenderFilter)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-blue-600 bg-white"
            >
              <option value="all">Tất cả</option>
              <option value="male">Nam (gồm ngưỡng chung)</option>
              <option value="female">Nữ (gồm ngưỡng chung)</option>
              <option value="common">Chỉ ngưỡng chung</option>
            </select>
          </div>

          {/* Khoảng tuổi Từ -> Đến */}
          <div className="md:col-span-3 space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Khoảng độ tuổi (Từ &rarr; Đến)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={150}
                value={ageFrom}
                onChange={(e) => {
                  setAgeFrom(e.target.value);
                  setActivePresetId('');
                }}
                placeholder="Từ tuổi"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-blue-600 bg-white"
              />
              <span className="text-slate-400 text-xs font-bold">-</span>
              <input
                type="number"
                min={0}
                max={150}
                value={ageTo}
                onChange={(e) => {
                  setAgeTo(e.target.value);
                  setActivePresetId('');
                }}
                placeholder="Đến tuổi"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-blue-600 bg-white"
              />
            </div>
          </div>
        </div>

        {/* Chọn nhanh nhóm tuổi */}
        <div className="flex items-center gap-1.5 flex-wrap pt-1">
          <span className="text-[11px] font-bold text-slate-500 mr-1">Nhóm tuổi nhanh:</span>
          {AGE_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer border ${
                  isActive
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bảng dữ liệu tham chiếu */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Table className="w-4 h-4 text-blue-600" />
            <span className="text-sm font-extrabold text-slate-900">
              Danh sách ngưỡng tham chiếu
            </span>
          </div>
          <span className="text-xs font-bold text-slate-500">
            Hiển thị{' '}
            <span className="text-blue-700 font-extrabold">{filteredThresholds.length}</span> /{' '}
            {thresholds.length} ngưỡng
          </span>
        </div>

        {errorMsg ? (
          <div className="p-8 text-center space-y-2">
            <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
            <p className="text-xs font-bold text-rose-700">{errorMsg}</p>
          </div>
        ) : isLoading ? (
          <div className="p-12 text-center space-y-2 text-slate-500 text-xs">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-600" />
            <p className="font-semibold">Đang tải dữ liệu ngưỡng tham chiếu sinh hiệu...</p>
          </div>
        ) : filteredThresholds.length === 0 ? (
          <div className="p-12 text-center space-y-2 text-slate-400 text-xs">
            <Table className="w-8 h-8 mx-auto text-slate-300" />
            <p className="font-bold text-slate-600">
              Không có ngưỡng tham chiếu nào khớp với điều kiện lọc.
            </p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-bold hover:bg-blue-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Xem tất cả ngưỡng</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-extrabold border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Chỉ số sinh hiệu</th>
                  <th className="py-3 px-4">Độ tuổi áp dụng</th>
                  <th className="py-3 px-4 text-center">Giới tính</th>
                  <th className="py-3 px-4 text-center">Khoảng bình thường</th>
                  <th className="py-3 px-4">Đơn vị</th>
                  <th className="py-3 px-4">Nguồn chuẩn y tế</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredThresholds.map((row) => {
                  const genderBadge = formatGenderBadge(row.gender);
                  const sourceInfo = extractSourceInfo(row.sourceReference);
                  return (
                    <tr
                      key={row.vitalThresholdId}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-900">{row.itemName}</div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {row.itemCode}
                          {row.loincCode ? ` • LOINC: ${row.loincCode}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-700">
                        {formatAgeRange(row.ageMin, row.ageMax)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${genderBadge.className}`}
                        >
                          {genderBadge.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center px-3 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 font-extrabold font-mono">
                          {row.minNormal} - {row.maxNormal}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-mono font-semibold">
                        {row.unit || '—'}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600 max-w-xs">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span>{sourceInfo.text}</span>
                          {sourceInfo.url && (
                            <a
                              href={sourceInfo.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 hover:underline font-bold shrink-0"
                            >
                              <span>Tài liệu</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

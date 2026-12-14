import { useMemo, useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { SUPPORTED_LANGUAGES } from "../data/languages";

interface LanguagesViewProps {
  currentTargetCode: string;
  onSelectAndOpen: (code: string) => void;
}

export function LanguagesView({ currentTargetCode, onSelectAndOpen }: LanguagesViewProps) {
  const [query, setQuery] = useState("");
  const [regionFilter, setRegionFilter] = useState("All");

  const regions = useMemo(() => {
    const unique = Array.from(new Set(SUPPORTED_LANGUAGES.map((l) => l.region))).sort();
    return ["All", ...unique];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SUPPORTED_LANGUAGES.filter((lang) => {
      if (regionFilter !== "All" && lang.region !== regionFilter) return false;
      if (!q) return true;
      return (
        lang.name.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q) ||
        lang.region.toLowerCase().includes(q)
      );
    });
  }, [query, regionFilter]);

  return (
    <div className="flex-1 overflow-y-auto bg-[#F7F8FA]">
      <div className="max-w-6xl mx-auto px-6 py-8">
        <div className="flex flex-wrap items-baseline justify-between gap-4 pb-6 border-b border-[#E5E7EB]">
          <div>
            <h1 className="text-2xl font-semibold text-[#111827] tracking-tight">Supported languages</h1>
            <p className="mt-1.5 text-sm text-[#4B5563]">
              Spoken input language is detected automatically. Pick any target language below to start translating.
            </p>
          </div>
          <div className="text-xs font-mono text-[#6B7280] tabular-nums">
            {filtered.length} of {SUPPORTED_LANGUAGES.length} languages
          </div>
        </div>

        {/* Filter Controls */}
        <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by language, native name, or code..."
              aria-label="Filter supported languages"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E5E7EB] rounded-lg text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {regions.slice(0, 6).map((region) => (
              <button
                key={region}
                type="button"
                onClick={() => setRegionFilter(region)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  regionFilter === region
                    ? "bg-[#111827] text-white"
                    : "bg-white text-[#4B5563] border border-[#E5E7EB] hover:bg-[#F9FAFB]"
                }`}
              >
                {region}
              </button>
            ))}
          </div>
        </div>

        {/* Directory Table */}
        <div className="mt-5 bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#FAFAFB] text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-4">Language</th>
                  <th className="py-3 px-4">Native name</th>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Region</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] text-sm">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-sm text-[#6B7280]">
                      No languages match your filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((lang) => {
                    const isCurrent = lang.code === currentTargetCode;
                    return (
                      <tr key={lang.code} className="hover:bg-[#FAFAFB] transition-colors">
                        <td className="py-3 px-4 font-medium text-[#111827]">{lang.name}</td>
                        <td className="py-3 px-4 text-[#4B5563]">{lang.nativeName}</td>
                        <td className="py-3 px-4 font-mono text-xs text-[#6B7280] tabular-nums">{lang.code}</td>
                        <td className="py-3 px-4 text-xs text-[#6B7280]">{lang.region}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onSelectAndOpen(lang.code)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                              isCurrent
                                ? "bg-[#EFF6FF] text-[#1D4ED8]"
                                : "text-[#111827] hover:bg-[#F3F4F6]"
                            }`}
                          >
                            {isCurrent ? "Selected" : "Translate"}
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

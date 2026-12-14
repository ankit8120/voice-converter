import { FormEvent, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { GlossaryTerm } from "../types";

interface GlossaryViewProps {
  terms: GlossaryTerm[];
  onAddTerm: (term: Omit<GlossaryTerm, "id">) => void;
  onToggleTerm: (id: string) => void;
  onDeleteTerm: (id: string) => void;
}

export function GlossaryView({ terms, onAddTerm, onToggleTerm, onDeleteTerm }: GlossaryViewProps) {
  const [term, setTerm] = useState("");
  const [preferred, setPreferred] = useState("");
  const [note, setNote] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!term.trim()) return;
    onAddTerm({
      term: term.trim(),
      preferred: preferred.trim(),
      note: note.trim(),
      enabled: true,
    });
    setTerm("");
    setPreferred("");
    setNote("");
  };

  const activeCount = terms.filter((t) => t.enabled).length;

  return (
    <div className="flex-1 overflow-y-auto bg-[#F7F8FA]">
      <div className="max-w-5xl mx-auto px-6 py-8">
        <div className="flex flex-wrap items-baseline justify-between gap-4 pb-6 border-b border-[#E5E7EB]">
          <div>
            <h1 className="text-2xl font-semibold text-[#111827] tracking-tight">Translation glossary</h1>
            <p className="mt-1.5 text-sm text-[#4B5563] max-w-2xl">
              Add brand names, acronyms, or specialized vocabulary. Enabled terms are sent as brief translation
              guidance whenever you start a live session.
            </p>
          </div>
          <div className="text-xs font-mono text-[#6B7280] tabular-nums">
            {activeCount} active · {terms.length} total
          </div>
        </div>

        {/* Add Term Form */}
        <form onSubmit={handleSubmit} className="mt-6 bg-white border border-[#E5E7EB] rounded-lg p-5">
          <h2 className="text-sm font-semibold text-[#111827] mb-4">Add glossary entry</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="glossary-term" className="block text-xs font-medium text-[#374151] mb-1.5">
                Source term
              </label>
              <input
                id="glossary-term"
                type="text"
                required
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="e.g. Parley, Kubernetes, ARR"
                className="w-full px-3 py-2 text-sm bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label htmlFor="glossary-preferred" className="block text-xs font-medium text-[#374151] mb-1.5">
                Preferred form (optional)
              </label>
              <input
                id="glossary-preferred"
                type="text"
                value={preferred}
                onChange={(e) => setPreferred(e.target.value)}
                placeholder="Leave blank to keep as-is"
                className="w-full px-3 py-2 text-sm bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label htmlFor="glossary-note" className="block text-xs font-medium text-[#374151] mb-1.5">
                Context note (optional)
              </label>
              <input
                id="glossary-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. product name, financial metric"
                className="w-full px-3 py-2 text-sm bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add term
            </button>
          </div>
        </form>

        {/* Glossary Table */}
        <div className="mt-6 bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
          {terms.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-[#111827]">No glossary terms configured</p>
              <p className="mt-1 text-xs text-[#6B7280] max-w-md mx-auto">
                Add domain-specific names or jargon above so the interpreter preserves or translates them consistently.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#FAFAFB] text-xs font-medium text-[#6B7280]">
                    <th className="py-3 px-4 w-16">Active</th>
                    <th className="py-3 px-4">Source term</th>
                    <th className="py-3 px-4">Preferred form</th>
                    <th className="py-3 px-4">Context note</th>
                    <th className="py-3 px-4 text-right w-20">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] text-sm">
                  {terms.map((item) => (
                    <tr key={item.id} className="hover:bg-[#FAFAFB] transition-colors">
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={item.enabled}
                          onChange={() => onToggleTerm(item.id)}
                          aria-label={`Enable glossary term ${item.term}`}
                          className="h-4 w-4 rounded border-[#D1D5DB] text-[#2563EB] focus:ring-[#2563EB] cursor-pointer"
                        />
                      </td>
                      <td className={`py-3 px-4 font-medium ${item.enabled ? "text-[#111827]" : "text-[#9CA3AF] line-through"}`}>
                        {item.term}
                      </td>
                      <td className="py-3 px-4 text-[#374151]">{item.preferred || "Preserve original"}</td>
                      <td className="py-3 px-4 text-[#6B7280]">{item.note || "—"}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteTerm(item.id)}
                          aria-label={`Delete glossary term ${item.term}`}
                          className="p-1.5 rounded-md text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

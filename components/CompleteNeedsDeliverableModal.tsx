"use client";

import { X } from "lucide-react";

export default function CompleteNeedsDeliverableModal({
  lang,
  onClose,
}: {
  lang: "el" | "en";
  onClose: () => void;
}) {
  const el = lang === "el";
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full">
        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-5 text-white rounded-t-2xl flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {el ? "Χρειάζεται παραδοτέο για ολοκλήρωση" : "A deliverable is needed to complete"}
          </h2>
          <button type="button" onClick={onClose} aria-label={el ? "Κλείσιμο" : "Close"} className="inline-flex min-h-11 min-w-11 items-center justify-center text-white hover:text-gray-200">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 space-y-3 text-sm text-slate-700">
          <p>
            {el
              ? "Για να ολοκληρωθεί η συνεργασία πρέπει πρώτα να υποβληθεί το παραδοτέο (link δημοσίευσης ή επιβεβαίωση παρουσίας) και να εγκριθεί. Έτσι η ολοκλήρωση είναι πραγματική και αποδεδειγμένη για όλους."
              : "To complete the collaboration, the deliverable (post link or attendance confirmation) must first be submitted and approved. That way completion is real and proven for everyone."}
          </p>
          <p>
            <strong>{el ? "Ο creator κερδίζει:" : "The creator gains:"}</strong>{" "}
            {el
              ? "η συνεργασία φαίνεται στο προφίλ και στα στατιστικά του και μπορεί να λάβει αξιολόγηση."
              : "the collaboration shows on their profile and stats, and they can receive a review."}
          </p>
          <p>
            <strong>{el ? "Το brand κερδίζει:" : "The brand gains:"}</strong>{" "}
            {el
              ? "αρχείο της συνεργασίας, αξιολόγηση του creator και εύκολη νέα πρόταση την επόμενη φορά."
              : "a record of the collaboration, a creator review, and an easy repeat proposal next time."}
          </p>
          <button type="button" onClick={onClose} className="w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white hover:bg-blue-700">
            {el ? "Κατάλαβα" : "Got it"}
          </button>
        </div>
      </div>
    </div>
  );
}

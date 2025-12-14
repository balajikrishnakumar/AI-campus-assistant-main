import React from "react";
import { Trash } from "lucide-react";

interface Props {
  documents: { id: string; name: string }[];
  selected: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

export default function DocumentSidebar({ documents, selected, onSelect, onDelete }: Props) {
  return (
    <div className="flex flex-col gap-2 overflow-y-auto">
      {documents.length === 0 && (
        <p className="text-gray-500 text-sm">No documents uploaded.</p>
      )}

      {documents.map((doc) => (
        <div
          key={doc.id}
          className={`flex justify-between items-center px-3 py-2 rounded-lg cursor-pointer transition
            ${selected === doc.id ? "bg-purple-600 text-white" : "bg-gray-800 text-gray-300 hover:bg-gray-700"}
          `}
          onClick={() => onSelect(doc.id)}
        >
          <span className="truncate">{doc.name}</span>

          {/* Delete button */}
          <Trash
            size={16}
            className="text-red-400 hover:text-red-300 ml-2"
            onClick={(e) => {
              e.stopPropagation(); // prevent selecting item
              onDelete(doc.id);
            }}
          />
        </div>
      ))}
    </div>
  );
}

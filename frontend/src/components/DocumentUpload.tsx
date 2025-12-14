// src/components/DocumentUpload.tsx
import React from "react";
import { studyAPI } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

export default function DocumentUpload({ onUploaded }) {
  const { toast } = useToast();

  const handleFile = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      await studyAPI.upload(file);
      toast({ title: "Uploaded successfully" });
      onUploaded();
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err?.response?.data?.error || "Something went wrong",
        variant: "destructive",
      });
    }
  };

  return (
    <label className="flex items-center justify-center bg-gradient-to-r from-purple-600 to-blue-600 text-white px-4 py-2 rounded-md cursor-pointer hover:opacity-90">
      Upload Document
      <input type="file" className="hidden" onChange={handleFile} />
    </label>
  );
}

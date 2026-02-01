import React, { useState, useMemo, useCallback } from 'react';
import { Upload, FileText, Download, Trash2, CheckCircle, AlertCircle, RefreshCw } from 'lucide-react';

// --- 1. UTILITIES & ALGORITHMS ---

// Simplified Levenshtein Distance for string similarity
const getLevenshteinDistance = (a, b) => {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const matrix = [];
  for (let i = 0; i <= b.length; i++) { matrix[i] = [i]; }
  for (let j = 0; j <= a.length; j++) { matrix[0][j] = j; }
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
};

// Calculate Similarity Score (0 to 1)
const calculateSimilarity = (str1, str2) => {
  if (!str1 || !str2) return 0;
  const s1 = str1.toLowerCase().replace(/[^\w\s]/gi, '').trim();
  const s2 = str2.toLowerCase().replace(/[^\w\s]/gi, '').trim();
  if (s1 === s2) return 1;
  const distance = getLevenshteinDistance(s1, s2);
  const maxLength = Math.max(s1.length, s2.length);
  return 1 - (distance / maxLength);
};

// Basic BibTeX Parser (Regex based for client-side simplicity)
const parseBibTeX = (content) => {
  const entries = [];
  // Split by @ to find entries, basic regex to capture type and body
  const rawEntries = content.split('@').slice(1);
  
  rawEntries.forEach((raw, index) => {
    const typeMatch = raw.match(/^(\w+)\s*{/);
    if (!typeMatch) return;
    
    const type = typeMatch[1];
    const bodyStart = raw.indexOf('{') + 1;
    
    // Simple bracket balancing to find the end of the entry
    let balance = 1;
    let bodyEnd = bodyStart;
    while (balance > 0 && bodyEnd < raw.length) {
      if (raw[bodyEnd] === '{') balance++;
      if (raw[bodyEnd] === '}') balance--;
      bodyEnd++;
    }
    
    const body = raw.slice(bodyStart, bodyEnd - 1);
    const [citationKey, ...fieldsRaw] = body.split(',');
    
    // Parse fields
    const fields = {};
    const fieldRegex = /(\w+)\s*=\s*[{"](.+?)[}"](?=,\s*\w+\s*=|\s*$)/gs;
    let match;
    // Heuristic field parsing (robust parsers are complex, this is a simplified version)
    // For production, use a library like 'bibtex-parser-js'
    const cleanBody = body.substring(body.indexOf(',') + 1);
    const props = cleanBody.split(/,\s*\n/); // Split by comma newline usually works for formatted bibs
    
    props.forEach(prop => {
        const eqIdx = prop.indexOf('=');
        if(eqIdx > -1) {
            const key = prop.slice(0, eqIdx).trim().toLowerCase();
            let val = prop.slice(eqIdx + 1).trim();
            // Remove surrounding braces/quotes
            val = val.replace(/^[{"]+|[}"]+,?$/g, ''); 
            fields[key] = val;
        }
    });

    entries.push({
      id: `entry-${index}`,
      type,
      citationKey: citationKey.trim(),
      fields,
      original: `@${type}{${body}}`
    });
  });
  return entries;
};

// Duplicate Detection Engine
const detectDuplicates = (entries) => {
  const groups = [];
  const processedIds = new Set();

  for (let i = 0; i < entries.length; i++) {
    if (processedIds.has(entries[i].id)) continue;

    const current = entries[i];
    const duplicates = [current];

    for (let j = i + 1; j < entries.length; j++) {
      if (processedIds.has(entries[j].id)) continue;
      
      const compare = entries[j];
      
      // WEIGHTED SCORING
      const titleSim = calculateSimilarity(current.fields.title, compare.fields.title);
      const authorSim = calculateSimilarity(current.fields.author, compare.fields.author);
      const yearMatch = current.fields.year === compare.fields.year ? 1 : 0;
      
      // Weights: Title (0.5), Author (0.3), Year (0.2)
      const score = (titleSim * 0.5) + (authorSim * 0.3) + (yearMatch * 0.2);

      // Threshold
      if (score > 0.80) { // High confidence
        duplicates.push(compare);
        processedIds.add(compare.id);
      }
    }

    if (duplicates.length > 1) {
      processedIds.add(current.id);
      groups.push({
        id: `group-${i}`,
        entries: duplicates,
        resolved: false,
        selectedId: duplicates[0].id // Default to keeping the first one
      });
    }
  }
  return groups;
};


// --- 2. COMPONENTS ---

const Header = () => (
  <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
    <div className="max-w-6xl mx-auto px-6 py-4 flex justify-between items-center">
      <div className="flex items-center gap-2">
        <div className="bg-blue-600 text-white p-2 rounded-lg">
          <FileText size={20} />
        </div>
        <h1 className="text-xl font-semibold text-gray-800 tracking-tight">Bib<span className="text-blue-600">Clean</span></h1>
      </div>
      <div className="text-sm text-gray-500">Client-Side Privacy Preserving</div>
    </div>
  </header>
);

const FileUploader = ({ onFileUpload }) => {
  const handleFile = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => onFileUpload(event.target.result, file.name);
      reader.readAsText(file);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-64 border-2 border-dashed border-gray-300 rounded-xl bg-gray-50 hover:bg-gray-100 transition-colors cursor-pointer relative">
      <input 
        type="file" 
        accept=".bib"
        onChange={handleFile}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      />
      <Upload size={48} className="text-gray-400 mb-4" />
      <p className="text-lg font-medium text-gray-700">Drop your .bib file here</p>
      <p className="text-sm text-gray-500 mt-2">or click to browse</p>
    </div>
  );
};

const DuplicateCard = ({ group, onSelect }) => {
  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden mb-6">
      <div className="bg-gray-50 px-6 py-3 border-b border-gray-200 flex justify-between items-center">
        <h3 className="font-medium text-gray-700 flex items-center gap-2">
          <AlertCircle size={18} className="text-orange-500" />
          Potential Duplicate Group
        </h3>
        <span className="text-xs bg-gray-200 text-gray-600 px-2 py-1 rounded-full">
          {group.entries.length} variations
        </span>
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-0 divide-y md:divide-y-0 md:divide-x divide-gray-100">
        {group.entries.map((entry) => (
          <div 
            key={entry.id} 
            className={`p-6 relative cursor-pointer transition-all ${
              group.selectedId === entry.id ? 'bg-blue-50/50' : 'hover:bg-gray-50'
            }`}
            onClick={() => onSelect(group.id, entry.id)}
          >
            <div className="absolute top-4 right-4">
              <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${
                group.selectedId === entry.id 
                  ? 'border-blue-600 bg-blue-600 text-white' 
                  : 'border-gray-300'
              }`}>
                {group.selectedId === entry.id && <CheckCircle size={14} />}
              </div>
            </div>

            <div className="space-y-3 pr-8">
              <div>
                <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Citation Key</span>
                <p className="font-mono text-sm text-blue-700">{entry.citationKey}</p>
              </div>
              
              <div>
                <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Title</span>
                <p className="font-medium text-gray-800 leading-snug">{entry.fields.title || "No Title"}</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Year</span>
                  <p className="text-sm text-gray-700">{entry.fields.year || "N/A"}</p>
                </div>
                <div>
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Type</span>
                  <p className="text-sm text-gray-700">{entry.type}</p>
                </div>
              </div>

              <div>
                <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Authors</span>
                <p className="text-sm text-gray-600 line-clamp-2">{entry.fields.author || "No Author"}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// --- 3. MAIN APPLICATION ---

export default function BibCleanApp() {
  const [step, setStep] = useState('upload'); // upload, processing, review, finished
  const [filename, setFilename] = useState('');
  const [entries, setEntries] = useState([]);
  const [duplicateGroups, setDuplicateGroups] = useState([]);
  const [stats, setStats] = useState({ total: 0, dups: 0 });

  const handleProcess = (content, name) => {
    setFilename(name);
    setStep('processing');
    
    // Simulate async processing for UX
    setTimeout(() => {
      const parsed = parseBibTeX(content);
      const groups = detectDuplicates(parsed);
      
      setEntries(parsed);
      setDuplicateGroups(groups);
      setStats({ 
        total: parsed.length, 
        dups: groups.reduce((acc, g) => acc + g.entries.length, 0) 
      });
      setStep('review');
    }, 800);
  };

  const handleSelectKeep = (groupId, entryId) => {
    setDuplicateGroups(prev => prev.map(g => 
      g.id === groupId ? { ...g, selectedId: entryId } : g
    ));
  };

  const handleExport = () => {
    // 1. Identify IDs to REMOVE (non-selected duplicates)
    const idsToRemove = new Set();
    duplicateGroups.forEach(group => {
      group.entries.forEach(entry => {
        if (entry.id !== group.selectedId) {
          idsToRemove.add(entry.id);
        }
      });
    });

    // 2. Filter entries
    const finalEntries = entries.filter(e => !idsToRemove.has(e.id));

    // 3. Reconstruct BibTeX
    // Note: We use the stored 'original' raw text to preserve formatting perfectly, 
    // rather than reconstructing from JSON which might lose custom formatting.
    const bibOutput = finalEntries.map(e => e.original).join('\n\n');

    // 4. Download
    const blob = new Blob([bibOutput], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clean_${filename}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const reset = () => {
    setStep('upload');
    setEntries([]);
    setDuplicateGroups([]);
  };

  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
      <Header />

      <main className="max-w-4xl mx-auto px-6 py-8">
        
        {/* STEP 1: UPLOAD */}
        {step === 'upload' && (
          <div className="space-y-6">
            <div className="text-center space-y-2 mb-10">
              <h2 className="text-3xl font-bold text-gray-800">Clean your Bibliography</h2>
              <p className="text-gray-500 max-w-lg mx-auto">
                Upload a .bib file to automatically detect and resolve duplicates using our privacy-preserving client-side engine.
              </p>
            </div>
            <FileUploader onFileUpload={handleProcess} />
          </div>
        )}

        {/* STEP 2: PROCESSING */}
        {step === 'processing' && (
          <div className="flex flex-col items-center justify-center py-20">
            <RefreshCw className="animate-spin text-blue-600 mb-4" size={40} />
            <p className="text-lg font-medium text-gray-700">Analyzing references...</p>
          </div>
        )}

        {/* STEP 3: REVIEW */}
        {step === 'review' && (
          <div className="space-y-6">
            
            {/* Stats Bar */}
            <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200 flex justify-between items-center">
              <div>
                <h2 className="font-bold text-gray-800">Review Duplicates</h2>
                <p className="text-sm text-gray-500">
                  Found <span className="font-medium text-orange-600">{duplicateGroups.length} groups</span> of duplicates in {stats.total} entries.
                </p>
              </div>
              <div className="flex gap-3">
                 <button onClick={reset} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
                  Cancel
                </button>
                <button 
                  onClick={handleExport}
                  className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-lg font-medium shadow-sm transition-all"
                >
                  <Download size={18} />
                  Export Clean File
                </button>
              </div>
            </div>

            {/* Content Area */}
            {duplicateGroups.length === 0 ? (
              <div className="text-center py-20 bg-white rounded-xl border border-dashed border-gray-300">
                <CheckCircle size={48} className="mx-auto text-green-500 mb-4" />
                <h3 className="text-xl font-medium text-gray-800">No duplicates found!</h3>
                <p className="text-gray-500 mt-2">Your library looks clean.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {duplicateGroups.map(group => (
                  <DuplicateCard 
                    key={group.id} 
                    group={group} 
                    onSelect={handleSelectKeep} 
                  />
                ))}
              </div>
            )}
          </div>
        )}

      </main>
    </div>
  );
}
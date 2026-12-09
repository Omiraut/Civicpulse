export const categories = [
  { id: 'waste', label: 'Waste & sanitation', department: 'civic', keywords: ['garbage', 'rubbish', 'waste', 'dump', 'trash', 'कचरा'], color: '#4d7c62' },
  { id: 'roads', label: 'Roads & potholes', department: 'works', keywords: ['pothole', 'road damage', 'broken road', 'खड्डा'], color: '#719479' },
  { id: 'lights', label: 'Street lighting', department: 'works', keywords: ['streetlight', 'street light', 'lamp', 'पथदिवा'], color: '#d49b54' },
  { id: 'drainage', label: 'Water & drainage', department: 'civic', keywords: ['drain', 'sewer', 'water leak', 'flood', 'गटार'], color: '#769da2' },
  { id: 'traffic', label: 'Traffic & signals', department: 'traffic', keywords: ['traffic', 'signal', 'वाहतूक'], color: '#8e8371' },
  { id: 'revenue', label: 'Land & revenue', department: 'revenue', keywords: ['land record', 'revenue', 'property record', 'सातबारा'], color: '#b69d74' },
  { id: 'police', label: 'Police services', department: 'police', keywords: ['police', 'fir', 'stolen', 'assault', 'crime', 'पोलीस'], color: '#6a7786' },
  { id: 'government', label: 'State & central services', department: 'government', keywords: ['state scheme', 'central ministry', 'state department'], color: '#85a096' },
  { id: 'other', label: 'Other / not sure', department: '', keywords: [], color: '#9b9f95' },
] as const;

export const departments = [
  { id: 'civic', label: 'Civic services' }, { id: 'works', label: 'Public works' },
  { id: 'traffic', label: 'Traffic authority' }, { id: 'revenue', label: 'Revenue department' },
  { id: 'police', label: 'Police' }, { id: 'government', label: 'State or central authority' },
];

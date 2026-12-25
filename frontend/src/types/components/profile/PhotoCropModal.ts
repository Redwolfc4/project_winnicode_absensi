export interface PhotoCropModalProps {
  file: File;
  title: string;
  hint: string;
  zoomLabel: string;
  cancelLabel: string;
  applyLabel: string;
  onClose: () => void;
  onApply: (file: File) => void;
}


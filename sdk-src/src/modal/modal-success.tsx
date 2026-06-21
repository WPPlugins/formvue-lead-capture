import { SuccessView } from "../shared/components/success-view.js";

interface ModalSuccessProps {
  onResend: () => void;
  name: string;
}

export function ModalSuccess({ onResend, name }: ModalSuccessProps) {
  return <SuccessView name={name} onResend={onResend} />;
}

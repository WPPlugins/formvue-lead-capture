import { SuccessView } from "../shared/components/success-view.js";

interface ContactSuccessProps {
  onResend: () => void;
  name: string;
}

export function ContactSuccess({ onResend, name }: ContactSuccessProps) {
  return <SuccessView name={name} onResend={onResend} />;
}

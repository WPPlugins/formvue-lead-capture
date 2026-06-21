import { SuccessView } from "../shared/components/success-view.js";

interface ContentSuccessProps {
  onResend: () => void;
  name: string;
}

export function ContentSuccess({ onResend, name }: ContentSuccessProps) {
  return <SuccessView name={name} onResend={onResend} />;
}

import { AlertCircle, LoaderCircle, PackageOpen } from "lucide-react";
export function StateView({ loading, error, empty, retry }: { loading: boolean; error?: string; empty?: string; retry?: () => void }) {
 if (loading) return <div className="state"><LoaderCircle className="spin"/><p>Loading…</p></div>;
 if (error) return <div className="state"><AlertCircle/><p>{error}</p>{retry && <button className="btn secondary" onClick={retry}>Try again</button>}</div>;
 if (empty) return <div className="state"><PackageOpen/><p>{empty}</p></div>;
 return null;
}

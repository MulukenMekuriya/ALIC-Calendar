import { Link } from "react-router-dom";
import { Button } from "@/shared/components/ui/button";
import { Home } from "lucide-react";
import { CHURCH_BRANDING } from "@/shared/constants/branding";

const NotFound = () => {
  return (
    <div className="flex min-h-screen items-center justify-center bg-page px-7 py-7">
      <div className="flex max-w-md flex-col items-center gap-[18px] text-center">
        <img
          src={CHURCH_BRANDING.logo.main}
          alt={CHURCH_BRANDING.logo.alt}
          className="h-14 w-14 rounded-full object-contain"
        />

        <p className="text-8xl font-bold leading-none tracking-[-0.02em] text-cross" aria-hidden>
          404
        </p>
        <h1 className="text-[32px] font-bold leading-tight tracking-[-0.02em] text-foreground">
          This page has wandered off.
        </h1>
        <p className="text-base text-text-secondary">
          The page you're looking for doesn't exist or may have been moved.
        </p>
        <p className="text-lg font-bold leading-normal tracking-[-0.02em] text-body">
          “The Son of Man came to seek and to save the lost.”
          <span className="block text-sm font-normal tracking-normal text-text-secondary">
            Luke 19:10
          </span>
        </p>
        <p lang="am" className="text-base text-text-secondary">
          ይህ ገጽ አልተገኘም
        </p>
        <Button asChild size="lg" className="mt-2 rounded-full px-7">
          <Link to="/public">
            <Home className="mr-2 h-4 w-4" />
            Go home
          </Link>
        </Button>
        <p className="text-sm text-muted-foreground">{CHURCH_BRANDING.name}</p>
      </div>
    </div>
  );
};

export default NotFound;

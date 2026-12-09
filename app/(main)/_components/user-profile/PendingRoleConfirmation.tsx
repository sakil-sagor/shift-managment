import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MessageCircle } from "lucide-react";

const ADMIN_WHATSAPP_E164 = "34631866432";
const ADMIN_WHATSAPP_DISPLAY = "+34631866432";

export function PendingRoleConfirmation() {
  return (
    <div className="container mx-auto max-w-lg px-4 py-16">
      <Card>
        <CardContent className="space-y-6 p-8 text-center">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              Waiting for admin confirmation
            </h1>
            <p className="text-muted-foreground">
              Please wait for admin confirmation for your user role. You can
              contact the admin through this number on WhatsApp.
            </p>
          </div>
          <Button asChild size="lg" className="w-full sm:w-auto">
            <a
              href={`https://wa.me/${ADMIN_WHATSAPP_E164}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle className="h-4 w-4" />
              {ADMIN_WHATSAPP_DISPLAY}
            </a>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

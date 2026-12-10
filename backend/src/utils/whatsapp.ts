import SystemSettings from '../models/SystemSettings';
import { logger } from './logger';

let cachedSettings: { whatsappNumber: string; whatsappBusinessId?: string; whatsappToken?: string } | null = null;
let lastFetch = 0;

async function getSettings() {
  const now = Date.now();
  if (!cachedSettings || now - lastFetch > 30000) {
    const settings = await SystemSettings.findOne().sort({ updatedAt: -1 });
    if (settings) {
      cachedSettings = {
        whatsappNumber: settings.whatsappNumber,
        whatsappBusinessId: settings.whatsappBusinessId,
        whatsappToken: settings.whatsappToken,
      };
    } else {
      /* No hardcoded fallback: sending before the number is configured would
         deliver patient messages to whatever number happened to be in the code. */
      cachedSettings = { whatsappNumber: '' };
    }
    lastFetch = now;
  }
  return cachedSettings;
}

function formatPhone(phone: string): string {
  const cleaned = phone.replace(/[^0-9]/g, '');
  if (cleaned.startsWith('0')) return '2' + cleaned.slice(1);
  if (cleaned.startsWith('+')) return cleaned.slice(1);
  return cleaned;
}

export async function sendWhatsAppMessage(patientPhone: string, message: string): Promise<boolean> {
  try {
    const settings = await getSettings();
    const formattedPhone = formatPhone(patientPhone);
    const fromNumber = settings.whatsappNumber;
    if (!fromNumber) {
      logger.error('[WhatsApp] no sender number configured — message not sent');
      return false;
    }

    /* Never log message bodies (patient PII) */
    logger.info(`[WhatsApp] from=${fromNumber} to=${formattedPhone} length=${message.length}`);

    // If Meta credentials are configured, use the real API
    if (settings.whatsappBusinessId && settings.whatsappToken) {
      const url = `https://graph.facebook.com/v21.0/${settings.whatsappBusinessId}/messages`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${settings.whatsappToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: formattedPhone,
          type: 'text',
          text: { body: message },
        }),
      });

      if (!response.ok) {
        logger.error('[WhatsApp] API error', { status: response.status });
        return false;
      }

      logger.info('[WhatsApp] message sent via Meta API');
      return true;
    }

    // Fallback: log to console (no Meta credentials configured)
    logger.warn('[WhatsApp] Meta credentials not configured — message logged only');
    return true;
  } catch (error) {
    logger.error('[WhatsApp] error', { message: error instanceof Error ? error.message : String(error) });
    return false;
  }
}

export async function getWhatsappNumber(): Promise<string> {
  const settings = await getSettings();
  return settings.whatsappNumber;
}

export function invalidateCache(): void {
  cachedSettings = null;
  lastFetch = 0;
}

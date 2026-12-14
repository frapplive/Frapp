import { View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { settingEntryById, settingsPageById } from "@repo/hooks";
import {
  MY_INVOICES_WORDS as WORDS,
  useMyInvoices,
} from "@repo/hooks/invoice-settings";
import {
  formatInvoiceAmount,
  invoiceMeta,
  invoiceStatusSymbol,
  invoiceStatusWord,
} from "@repo/hooks/plan-billing-settings";
import { settingWebUrl } from "@/lib/settings/settings-search";
import { color } from "../theme";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";

/**
 * Settings › Account › My invoices on the phone (#7900), mirroring web's
 * `apps/web/frapp/settings/my-invoices.tsx`: the viewer's own invoices,
 * unpaid first, with what they owe as the header's count. The new phone
 * has no Pay yet (#7916; today's phone pays through Stripe's sheet), so
 * while something is open a Pay on the web row opens the dashboard's My
 * invoices, the route today's row took. Hidden while dues is beta-off.
 */
export function MyInvoicesScreen() {
  const mine = useMyInvoices();
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={settingsPageById("account").title}
          title={WORDS.title}
        />
      }
    >
      <View>
        <SectionHeader
          title={WORDS.title}
          count={
            mine.status === "ready" && mine.owed > 0
              ? WORDS.owe(formatInvoiceAmount(mine.owed))
              : undefined
          }
        />
        {mine.status === "loading" ? (
          <Skeleton label={WORDS.loading}>
            <Group>
              <SkeletonRow lead="thing" />
              <SkeletonRow lead="thing" />
            </Group>
          </Skeleton>
        ) : mine.status === "error" ? (
          <ErrorCard
            title={WORDS.loadFailed}
            error={mine.error}
            onRetry={mine.retry}
            retrying={mine.retrying}
          />
        ) : mine.invoices.length === 0 ? (
          <EmptyLine line={WORDS.none} />
        ) : (
          <Group>
            {mine.invoices.map((invoice) => (
              <Row
                key={invoice.id}
                lead={
                  <StatusSymbol
                    status={invoiceStatusSymbol(invoice.status)}
                    word={invoiceStatusWord(invoice.status)}
                  />
                }
                title={invoice.title}
                meta={[
                  formatInvoiceAmount(invoice.amount),
                  invoiceStatusWord(invoice.status),
                  invoiceMeta(invoice, null),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
            ))}
          </Group>
        )}
        {mine.status === "ready" && mine.owed > 0 ? <PayOnWebRow /> : null}
      </View>
    </Screen>
  );
}

/** Opens the web dashboard's My invoices, where Pay is. */
function PayOnWebRow() {
  const entry = settingEntryById("my-invoices");
  const url = entry ? settingWebUrl(entry) : null;
  if (!url) return null;
  return (
    <Group>
      <Row
        title={WORDS.payOnWeb}
        trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
        onOpen={() =>
          void WebBrowser.openBrowserAsync(url).catch(() =>
            toast({ line: WORDS.browserFailed }),
          )
        }
      />
    </Group>
  );
}

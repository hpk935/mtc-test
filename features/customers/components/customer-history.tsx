'use client';

import type { ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Card, CardHeader } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface CustomerHistoryProps {
  purchaseCount: number;
  paymentCount: number;
  purchases: ReactNode;
  payments: ReactNode;
}

type HistoryTab = 'purchases' | 'payments';

// The open tab lives in the URL (?history=payments; Purchase History when
// absent). Paging either list keeps the current query string, so it comes
// back on the same tab, and Back/Forward move the tab with the URL.
const TAB_PARAM = 'history';

/** The customer's Purchase History and Payment History, one tab each. */
export function CustomerHistory({
  purchaseCount,
  paymentCount,
  purchases,
  payments,
}: CustomerHistoryProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab: HistoryTab =
    searchParams.get(TAB_PARAM) === 'payments' ? 'payments' : 'purchases';

  function showTab(value: HistoryTab) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === 'payments') {
      params.set(TAB_PARAM, value);
    } else {
      params.delete(TAB_PARAM);
    }
    const query = params.toString();
    // No server round trip: both lists are already on the page. Next keeps
    // useSearchParams in step with replaceState.
    window.history.replaceState(
      null,
      '',
      query ? `${pathname}?${query}` : pathname,
    );
  }

  return (
    <Card>
      <Tabs
        value={tab}
        onValueChange={(value) => showTab(value as HistoryTab)}
        className="gap-4">
        <CardHeader>
          <TabsList>
            <TabsTrigger value="purchases">
              Purchase History{' '}
              <span className="text-muted-foreground font-normal">
                ({purchaseCount})
              </span>
            </TabsTrigger>
            <TabsTrigger value="payments">
              Payment History{' '}
              <span className="text-muted-foreground font-normal">
                ({paymentCount})
              </span>
            </TabsTrigger>
          </TabsList>
        </CardHeader>
        <TabsContent value="purchases" className="px-4">
          {purchases}
        </TabsContent>
        <TabsContent value="payments" className="px-4">
          {payments}
        </TabsContent>
      </Tabs>
    </Card>
  );
}

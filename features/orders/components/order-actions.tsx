'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Ban, FileText, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { voidOrder, postToInvoice } from '../actions';

interface OrderActionsProps {
  orderNumber: string;
  orderStatus: string;
  isAdmin: boolean;
}

export function OrderActions({
  orderNumber,
  orderStatus,
  isAdmin,
}: OrderActionsProps) {
  const [voidOpen, setVoidOpen] = useState(false);
  const [postOpen, setPostOpen] = useState(false);
  const [isVoiding, setIsVoiding] = useState(false);
  const [isPosting, setIsPosting] = useState(false);

  if (orderStatus !== 'open' || !isAdmin) {
    return null;
  }

  async function handlePost() {
    setIsPosting(true);
    const result = await postToInvoice(orderNumber);
    if (!result.success) {
      toast.error(result.error);
      setIsPosting(false);
    }
    // redirect happens in the action on success
  }

  async function handleVoid() {
    setIsVoiding(true);
    const result = await voidOrder(orderNumber);
    if (!result.success) {
      toast.error(result.error);
      setIsVoiding(false);
    } else {
      setVoidOpen(false);
      toast.success('Order voided successfully.');
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" asChild>
        <Link href={`/orders/${orderNumber}/edit`}>
          <Pencil className="mr-2 size-4" />
          Edit
        </Link>
      </Button>

      <Dialog open={postOpen} onOpenChange={setPostOpen}>
        <DialogTrigger asChild>
          <Button size="sm">
            <FileText className="mr-2 size-4" />
            Post to Invoice
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Post to Invoice</DialogTitle>
            <DialogDescription>
              This will create an invoice from order {orderNumber} and mark the
              order as invoiced. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPostOpen(false)}
              disabled={isPosting}>
              Cancel
            </Button>
            <Button onClick={handlePost} disabled={isPosting}>
              {isPosting ? 'Posting...' : 'Post to Invoice'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={voidOpen} onOpenChange={setVoidOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm">
            <Ban className="mr-2 size-4" />
            Void
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Void Order</DialogTitle>
            <DialogDescription>
              Are you sure you want to void order {orderNumber}? The order will
              be kept for records but can no longer be edited or invoiced.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setVoidOpen(false)}
              disabled={isVoiding}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleVoid}
              disabled={isVoiding}>
              {isVoiding ? 'Voiding...' : 'Void Order'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

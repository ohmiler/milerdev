import type { ComponentProps, ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { HOSTINGER_AFFILIATE_URL, HOSTINGER_LINK_REL } from '@/lib/content/hostinger';

type HostingerLinkProps = Pick<ComponentProps<typeof Button>, 'variant' | 'size' | 'className'> & {
  children: ReactNode;
};

/** Every call to action on /hostinger: the owner's affiliate link, in a new tab, marked as a paid link. */
export default function HostingerLink({ children, variant = 'hero', size = 'hero', className }: HostingerLinkProps) {
  return (
    <Button asChild variant={variant} size={size} className={className}>
      <a href={HOSTINGER_AFFILIATE_URL} target="_blank" rel={HOSTINGER_LINK_REL}>
        {children}
        <span className="sr-only"> (เปิดในแท็บใหม่)</span>
        <ArrowUpRight data-icon="inline-end" aria-hidden="true" />
      </a>
    </Button>
  );
}

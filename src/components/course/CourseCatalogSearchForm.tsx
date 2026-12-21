'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import {
  buildCourseCatalogHref,
  courseCatalogFormFields,
  type CourseCatalogQuery,
} from '@/lib/courses/catalog-query';

/**
 * Search by course title, summary, or topic tag. Progressive enhancement:
 * native GET submission works before JavaScript loads; with JS enabled, client navigation avoids a full reload.
 */
export function CourseCatalogSearch({ query }: { query: CourseCatalogQuery }) {
  const router = useRouter();
  const clearHref = buildCourseCatalogHref(query, { search: '', page: 1 });

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const search = String(formData.get('search') ?? '').trim();
    router.push(buildCourseCatalogHref(query, { search, page: 1 }));
  };

  return (
    <form
      method="GET"
      action="/courses"
      role="search"
      onSubmit={handleSubmit}
      className="flex w-full items-center gap-2"
    >
      <label htmlFor="course-catalog-search" className="sr-only">ค้นหาคอร์ส</label>
      <InputGroup className="h-12 flex-1 bg-background">
        <InputGroupAddon>
          <Search aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput
          key={query.search}
          id="course-catalog-search"
          type="search"
          name="search"
          defaultValue={query.search}
          placeholder="ค้นหา เช่น JavaScript, React"
          enterKeyHint="search"
          className="[&::-webkit-search-cancel-button]:appearance-none"
        />
        {query.search ? (
          <InputGroupAddon align="inline-end" className="py-0 pr-0.5">
            <Link
              href={clearHref}
              aria-label="ล้างคำค้น"
              className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <X className="size-4" aria-hidden="true" />
            </Link>
          </InputGroupAddon>
        ) : null}
      </InputGroup>
      <Button type="submit" variant="secondary" className="h-12 shrink-0 px-4">
        ค้นหา
      </Button>
      {courseCatalogFormFields(query, 'search').map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
    </form>
  );
}

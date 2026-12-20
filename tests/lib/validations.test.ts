import { describe, it, expect } from 'vitest';
import {
    createCourseSchema,
    updateCourseSchema,
    updateUserSchema,
    createTagSchema,
    createLessonSchema,
    parseStrictThbPrice,
    validateBody,
} from '@/lib/validations/admin';

describe('Admin Validation Schemas', () => {

    describe('createCourseSchema', () => {
        it('should accept valid course data', () => {
            const result = createCourseSchema.safeParse({
                title: 'React Fundamentals',
                description: 'Learn React from scratch',
                price: '1990',
                status: 'draft',
            });
            expect(result.success).toBe(true);
        });

        it('should reject empty title', () => {
            const result = createCourseSchema.safeParse({ title: '' });
            expect(result.success).toBe(false);
        });

        it('should reject missing title', () => {
            const result = createCourseSchema.safeParse({ description: 'No title' });
            expect(result.success).toBe(false);
        });

        it('should reject invalid status', () => {
            const result = createCourseSchema.safeParse({
                title: 'Test',
                status: 'invalid_status',
            });
            expect(result.success).toBe(false);
        });

        it('should normalize valid course prices as canonical two-decimal THB strings', () => {
            expect(createCourseSchema.safeParse({ title: 'Test', price: 1990 })).toMatchObject({ success: true, data: { price: '1990.00' } });
            expect(createCourseSchema.safeParse({ title: 'Test', price: '1990' })).toMatchObject({ success: true, data: { price: '1990.00' } });
            expect(createCourseSchema.safeParse({ title: 'Test', price: '1990.5' })).toMatchObject({ success: true, data: { price: '1990.50' } });
            expect(createCourseSchema.safeParse({ title: 'Test', price: 19.99 })).toMatchObject({ success: true, data: { price: '19.99' } });
            expect(createCourseSchema.safeParse({ title: 'Test', price: 0 })).toMatchObject({ success: true, data: { price: '0.00' } });
            expect(createCourseSchema.safeParse({ title: 'Test', price: '0' })).toMatchObject({ success: true, data: { price: '0.00' } });
            expect(createCourseSchema.safeParse({ title: 'Test', price: '99999999.99' })).toMatchObject({ success: true, data: { price: '99999999.99' } });
        });

        it.each([
            '',
            '   ',
            -1,
            '-100',
            '+100',
            'abc',
            '1e2',
            1e-7,
            '0x10',
            '1,000',
            '10.',
            '.5',
            '10.123',
            10.123,
            '0.004',
            100_000_000,
            '999999999.99',
            Number.NaN,
            Number.POSITIVE_INFINITY,
        ])(
            'should reject blank, malformed, sub-satang, negative, or overflowing course price %j',
            (price) => {
                const result = createCourseSchema.safeParse({ title: 'Test', price });
                expect(result.success).toBe(false);
            },
        );

        it('parses strict THB prices with exact satang arithmetic', () => {
            expect(parseStrictThbPrice('000')).toBe('0.00');
            expect(parseStrictThbPrice('0019.9')).toBe('19.90');
            expect(parseStrictThbPrice(19.99)).toBe('19.99');
            expect(parseStrictThbPrice('99999999.99')).toBe('99999999.99');
            expect(parseStrictThbPrice('100000000.00')).toBeNull();
            expect(parseStrictThbPrice('')).toBeNull();
            expect(parseStrictThbPrice('19.999')).toBeNull();
        });

        it('should accept empty thumbnailUrl', () => {
            const result = createCourseSchema.safeParse({ title: 'Test', thumbnailUrl: '' });
            expect(result.success).toBe(true);
        });

        it('should reject title longer than 255 chars', () => {
            const result = createCourseSchema.safeParse({ title: 'x'.repeat(256) });
            expect(result.success).toBe(false);
        });
    });

    describe('updateCourseSchema', () => {
        it('should accept partial update (only title)', () => {
            const result = updateCourseSchema.safeParse({ title: 'New Title' });
            expect(result.success).toBe(true);
        });

        it('should accept empty object (no changes)', () => {
            const result = updateCourseSchema.safeParse({});
            expect(result.success).toBe(true);
        });

        it('should accept promoPrice field and clear empty string to null', () => {
            const parsedNum = updateCourseSchema.safeParse({ promoPrice: '990' });
            expect(parsedNum.success && parsedNum.data.promoPrice).toBe('990.00');
            const parsedZero = updateCourseSchema.safeParse({ promoPrice: 0 });
            expect(parsedZero.success && parsedZero.data.promoPrice).toBe('0.00');
            const parsedEmpty = updateCourseSchema.safeParse({ promoPrice: '' });
            expect(parsedEmpty.success && parsedEmpty.data.promoPrice).toBeNull();
            const parsedWhitespace = updateCourseSchema.safeParse({ promoPrice: '   ' });
            expect(parsedWhitespace.success && parsedWhitespace.data.promoPrice).toBeNull();
            const parsedNull = updateCourseSchema.safeParse({ promoPrice: null });
            expect(parsedNull.success && parsedNull.data.promoPrice).toBeNull();
        });

        it.each([-1, '-50', 'abc', '99.999', 99.999, '1e2', '0x10', '1,000', 100_000_000, Number.NaN])(
            'should reject invalid, sub-satang, negative, or overflowing promoPrice %j',
            (promoPrice) => {
                const result = updateCourseSchema.safeParse({ promoPrice });
                expect(result.success).toBe(false);
            },
        );

        it('should reject lifecycle status changes', () => {
            const result = updateCourseSchema.safeParse({ status: 'archived' });
            expect(result.success).toBe(false);
        });

        // A course whose stored cover predates https CDN URLs must still save: the edit form
        // sends the stored value back on every save, even when only the price changed.
        it.each([
            ['https://cdn.example.com/course.jpg', 'https://cdn.example.com/course.jpg'],
            ['cdn.example.com/course.jpg', 'https://cdn.example.com/course.jpg'],
            ['//cdn.example.com/course.jpg', 'https://cdn.example.com/course.jpg'],
            ['/uploads/course.jpg', '/uploads/course.jpg'],
            ['  https://cdn.example.com/course.jpg  ', 'https://cdn.example.com/course.jpg'],
            ['', ''],
        ])('saves the legacy cover %j as %j', (thumbnailUrl, expected) => {
            const result = updateCourseSchema.safeParse({ price: '2500.00', thumbnailUrl });
            expect(result.success && result.data.thumbnailUrl).toBe(expected);
        });

        it.each(['javascript:alert(1)', 'data:image/png;base64,abc', 'not a url'])(
            'rejects the unusable cover %j with a Thai message that says how to fix it',
            (thumbnailUrl) => {
                const result = updateCourseSchema.safeParse({ thumbnailUrl });
                expect(result.success).toBe(false);
                expect(result.error?.issues[0].message).toContain('กรุณาอัปโหลดรูปใหม่หรือกดลบรูป');
            },
        );

        it('explains an over-long title in Thai', () => {
            const result = updateCourseSchema.safeParse({ title: 'x'.repeat(256) });
            expect(result.error?.issues[0].message).toBe('ชื่อคอร์สยาวเกิน 255 ตัวอักษร');
        });
    });

    describe('updateUserSchema', () => {
        it('should accept valid role change', () => {
            const result = updateUserSchema.safeParse({ role: 'admin' });
            expect(result.success).toBe(true);
        });

        it('should reject invalid role', () => {
            const result = updateUserSchema.safeParse({ role: 'superadmin' });
            expect(result.success).toBe(false);
        });

        it('should accept name update only', () => {
            const result = updateUserSchema.safeParse({ name: 'John Doe' });
            expect(result.success).toBe(true);
        });
    });

    describe('createTagSchema', () => {
        it('should accept valid tag', () => {
            expect(createTagSchema.safeParse({ name: 'React' }).success).toBe(true);
        });

        it('should reject empty tag name', () => {
            expect(createTagSchema.safeParse({ name: '' }).success).toBe(false);
        });

        it('should reject tag name over 100 chars', () => {
            expect(createTagSchema.safeParse({ name: 'x'.repeat(101) }).success).toBe(false);
        });

        it('should trim whitespace', () => {
            const result = createTagSchema.safeParse({ name: '  React  ' });
            expect(result.success).toBe(true);
            if (result.success) {
                expect(result.data.name).toBe('React');
            }
        });
    });

    describe('createLessonSchema', () => {
        it('should accept valid lesson', () => {
            const result = createLessonSchema.safeParse({
                title: 'Introduction to React',
                content: 'Learn the basics',
                isFreePreview: true,
            });
            expect(result.success).toBe(true);
        });

        it('should reject negative orderIndex', () => {
            const result = createLessonSchema.safeParse({
                title: 'Test',
                orderIndex: -1,
            });
            expect(result.success).toBe(false);
        });
    });

    describe('validateBody helper', () => {
        it('should return success with data on valid input', () => {
            const result = validateBody(createTagSchema, { name: 'React' });
            expect(result.success).toBe(true);
            if (result.success) {
                expect(result.data.name).toBe('React');
            }
        });

        it('should return error message on invalid input', () => {
            const result = validateBody(createTagSchema, { name: '' });
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error).toBeTruthy();
                expect(typeof result.error).toBe('string');
            }
        });

        it('should return error on completely wrong input', () => {
            const result = validateBody(createCourseSchema, { random: 'data' });
            expect(result.success).toBe(false);
        });
    });
});

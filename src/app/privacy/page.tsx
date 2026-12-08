import MainContent from '@/components/layout/MainContent';
import type { Metadata } from 'next';
import Link from 'next/link';
import LegalDocument, { LegalSection } from '@/components/content/LegalDocument';
import Footer from '@/components/layout/Footer';
import Navbar from '@/components/layout/Navbar';
import { DEFAULT_OG_IMAGE } from '@/lib/content/seo';

const privacyTitle = 'นโยบายความเป็นส่วนตัว';
const privacyDescription = 'รายละเอียดการเก็บ ใช้ แบ่งปัน และดูแลข้อมูลส่วนตัวของสมาชิก MilerDev';

export const metadata: Metadata = {
  title: privacyTitle,
  description: privacyDescription,
  alternates: { canonical: '/privacy' },
  openGraph: {
    title: privacyTitle,
    description: privacyDescription,
    url: '/privacy',
    siteName: 'MilerDev',
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: 'summary',
    title: `${privacyTitle} | MilerDev`,
    description: privacyDescription,
    images: [DEFAULT_OG_IMAGE.url],
  },
};

const sections = [
  { id: 'privacy-collection', title: 'ข้อมูลที่เราเก็บรวบรวม' },
  { id: 'privacy-purpose', title: 'วัตถุประสงค์ในการใช้ข้อมูล' },
  { id: 'privacy-sharing', title: 'การแบ่งปันข้อมูล' },
  { id: 'privacy-cookies', title: 'คุกกี้ (Cookies)' },
  { id: 'privacy-security', title: 'การรักษาความปลอดภัย' },
  { id: 'privacy-rights', title: 'สิทธิ์ของคุณ' },
  { id: 'privacy-minors', title: 'ผู้เยาว์' },
  { id: 'privacy-changes', title: 'การเปลี่ยนแปลงนโยบาย' },
  { id: 'privacy-contact', title: 'ติดต่อเรา' },
];

export default function PrivacyPage() {
  return (
    <>
      <Navbar />
      <MainContent className="bg-background">
        <LegalDocument
          title="นโยบายความเป็นส่วนตัว"
          lede="ข้อมูลเกี่ยวกับสิ่งที่ MilerDev เก็บ เหตุผลที่ใช้ข้อมูล ผู้ให้บริการที่เกี่ยวข้อง และช่องทางสำหรับใช้สิทธิ์ของคุณ"
          updatedLabel="อัปเดตล่าสุด: 4 ตุลาคม 2569"
          sections={sections}
        >
          <LegalSection id="privacy-collection" number="01" title="ข้อมูลที่เราเก็บรวบรวม">
            <p>ผู้ควบคุมข้อมูลส่วนบุคคลคือ ปฏิภาณ เพ็งเภา ผู้ดำเนินการเว็บไซต์ MilerDev ติดต่อเรื่องข้อมูลส่วนบุคคลได้ที่ milerdev.official@gmail.com</p>
            <p>เมื่อคุณใช้งาน MilerDev เราอาจเก็บรวบรวมข้อมูลดังต่อไปนี้:</p>
            <ul>
              <li><strong>ข้อมูลบัญชี:</strong> ชื่อ, อีเมล, รูปโปรไฟล์ ที่คุณให้เมื่อสมัครสมาชิก</li>
              <li><strong>ข้อมูลการชำระเงิน:</strong> ประวัติการชำระเงิน, สลิปโอนเงิน (เราไม่เก็บข้อมูลบัตรเครดิต เนื่องจากใช้ระบบ Stripe ในการประมวลผล)</li>
              <li><strong>ข้อมูลการเรียน:</strong> ประวัติการลงทะเบียน, ความคืบหน้าการเรียน, ใบรับรองที่ได้รับ</li>
              <li><strong>ข้อมูลการใช้งาน:</strong> ข้อมูลการเข้าใช้เว็บไซต์, ประเภทเบราว์เซอร์, ที่อยู่ IP</li>
            </ul>
          </LegalSection>

          <LegalSection id="privacy-purpose" number="02" title="วัตถุประสงค์ในการใช้ข้อมูล">
            <p>เราใช้ข้อมูลของคุณเพื่อ:</p>
            <ul>
              <li>ให้บริการแพลตฟอร์มเรียนออนไลน์และจัดการบัญชีผู้ใช้</li>
              <li>ประมวลผลการชำระเงินและออกใบรับรอง</li>
              <li>ส่งอีเมลยืนยันการลงทะเบียน, การชำระเงิน และใบรับรอง</li>
              <li>แจ้งประกาศสำคัญและข่าวสารเกี่ยวกับคอร์สที่คุณลงทะเบียน</li>
              <li>ปรับปรุงและพัฒนาคุณภาพของแพลตฟอร์ม</li>
              <li>ป้องกันการใช้งานที่ไม่เหมาะสมและรักษาความปลอดภัย</li>
            </ul>
          </LegalSection>

          <LegalSection id="privacy-sharing" number="03" title="การแบ่งปันข้อมูล">
            <p>เราจะไม่ขาย แลกเปลี่ยน หรือเปิดเผยข้อมูลส่วนตัวของคุณให้กับบุคคลที่สาม ยกเว้นในกรณีดังนี้:</p>
            <ul>
              <li><strong>ผู้ให้บริการชำระเงิน:</strong> Stripe สำหรับการประมวลผลบัตรเครดิต/เดบิต</li>
              <li><strong>ผู้ตรวจสอบสลิป:</strong> SlipOK สำหรับตรวจสอบหลักฐานการโอนเงิน</li>
              <li><strong>ผู้ให้บริการวิดีโอ:</strong> Bunny.net หรือผู้ให้บริการของวิดีโอที่ฝัง สำหรับแสดงบทเรียนและวิดีโอตัวอย่าง</li>
              <li><strong>การเข้าสู่ระบบด้วย Google:</strong> รับข้อมูลบัญชีที่จำเป็นเมื่อคุณเลือกใช้ช่องทางนี้</li>
              <li><strong>ผู้ให้บริการอีเมล:</strong> สำหรับการส่งอีเมลยืนยันและแจ้งเตือน</li>
              <li><strong>กรณีที่กฎหมายกำหนด:</strong> เมื่อได้รับคำสั่งจากหน่วยงานที่มีอำนาจตามกฎหมาย</li>
            </ul>
          </LegalSection>

          <LegalSection id="privacy-cookies" number="04" title="คุกกี้ (Cookies)">
            <p>เราใช้คุกกี้เฉพาะที่จำเป็นต่อการให้บริการ:</p>
            <ul>
              <li><strong>คุกกี้ที่จำเป็น:</strong> สำหรับการล็อกอินและรักษาเซสชั่นการใช้งาน</li>
            </ul>
            <p>MilerDev ไม่ใช้คุกกี้หรือโค้ดติดตามเพื่อเก็บสถิติการใช้งานหรือเพื่อโฆษณา เราดูภาพรวมการค้นหาเว็บไซต์จาก Google Search Console ซึ่งเป็นสถิติรวมที่ Google จัดทำจากผลการค้นหา โดยไม่มีโค้ดติดตามบนหน้าเว็บของเรา</p>
            <p>สถิติส่วนเสริมที่เคยเก็บตามความยินยอมก่อนวันที่ 4 ตุลาคม 2569 จะถูกลบออกจากระบบ คุกกี้ milerdev_consent ที่อาจยังอยู่ในเบราว์เซอร์ของคุณไม่ได้ถูกใช้งานแล้ว และลบได้จากการตั้งค่าเบราว์เซอร์</p>
            <p>ตัวเล่นวิดีโอ Bunny ติดต่อผู้ให้บริการเมื่อโหลดในหน้าบทเรียน และอาจส่งข้อมูลทางเทคนิคก่อนกดเล่น เช่น ค่าความหน่วงและคุณภาพการเล่น เพื่อส่งวิดีโอและดูแลประสิทธิภาพ ตามเอกสารของ Bunny ตัวเล่นอาจใช้ localStorage ในเบราว์เซอร์เพื่อจดจำการตั้งค่าหรือตำแหน่งเล่น ข้อมูลเหล่านี้อยู่ในความดูแลของผู้ให้บริการวิดีโอ ไม่ใช่สถิติที่ MilerDev เก็บ อ่านรายละเอียดจาก <a href="https://bunny.net/docs/stream/data-and-privacy">เอกสารข้อมูลและความเป็นส่วนตัวของ Bunny</a></p>
          </LegalSection>

          <LegalSection id="privacy-security" number="05" title="การรักษาความปลอดภัย">
            <p>เราใช้มาตรการรักษาความปลอดภัยที่เหมาะสมเพื่อปกป้องข้อมูลของคุณ:</p>
            <ul>
              <li>จัดเก็บรหัสผ่านเป็นค่าแฮช โดยใช้ PBKDF2-SHA256 สำหรับรหัสผ่านที่ตั้งใหม่ และยังรองรับ Argon2id กับ bcrypt ของบัญชีเดิม</li>
              <li>เมื่อตั้งรหัสผ่านใหม่ ระบบส่งเฉพาะส่วนต้น 5 ตัวของค่า SHA-1 ไปยังบริการ Pwned Passwords เพื่อตรวจข้อมูลรั่วไหล ไม่ส่งรหัสผ่านหรืออีเมลไปกับคำขอนี้</li>
              <li>การเชื่อมต่อผ่าน HTTPS เพื่อเข้ารหัสข้อมูลระหว่างการส่ง</li>
              <li>การจำกัดการเข้าถึงข้อมูลเฉพาะผู้ที่ได้รับอนุญาต</li>
              <li>การประมวลผลบัตรเครดิตผ่าน Stripe ซึ่งผ่านมาตรฐาน PCI DSS</li>
            </ul>
          </LegalSection>

          <LegalSection id="privacy-rights" number="06" title="สิทธิ์ของคุณ">
            <p>คุณมีสิทธิ์ดังต่อไปนี้เกี่ยวกับข้อมูลส่วนตัวของคุณ:</p>
            <ul>
              <li><strong>สิทธิ์ในการเข้าถึง:</strong> ขอดูข้อมูลส่วนตัวที่เราเก็บเกี่ยวกับคุณ</li>
              <li><strong>สิทธิ์ในการแก้ไข:</strong> ขอแก้ไขข้อมูลที่ไม่ถูกต้อง</li>
              <li><strong>สิทธิ์ในการลบ:</strong> ขอให้ลบข้อมูลของคุณ (ภายใต้เงื่อนไขที่กฎหมายอนุญาต)</li>
              <li><strong>สิทธิ์ในการคัดค้าน:</strong> คัดค้านการใช้ข้อมูลของคุณเพื่อวัตถุประสงค์บางอย่าง</li>
            </ul>
            <p>หากต้องการใช้สิทธิ์ใดๆ กรุณาติดต่อเราผ่านอีเมล milerdev.official@gmail.com</p>
          </LegalSection>

          <LegalSection id="privacy-minors" number="07" title="ผู้เยาว์">
            <p>หากคุณอายุต่ำกว่า 18 ปี กรุณาขอความยินยอมจากผู้ปกครองก่อนใช้งาน MilerDev หรือให้ข้อมูลส่วนตัวใดๆ</p>
          </LegalSection>

          <LegalSection id="privacy-changes" number="08" title="การเปลี่ยนแปลงนโยบาย">
            <p>เราอาจปรับปรุงนโยบายความเป็นส่วนตัวเป็นครั้งคราว การเปลี่ยนแปลงจะมีผลเมื่อเผยแพร่บนเว็บไซต์ เราแนะนำให้คุณตรวจสอบหน้านี้เป็นระยะ</p>
          </LegalSection>

          <LegalSection id="privacy-contact" number="09" title="ติดต่อเรา">
            <p>หากมีคำถามเกี่ยวกับนโยบายความเป็นส่วนตัว สามารถติดต่อได้ที่:</p>
            <ul>
              <li>อีเมล: milerdev.official@gmail.com</li>
              <li>Facebook: MilerDev</li>
              <li>หน้าติดต่อ: <Link href="/contact">milerdev.com/contact</Link></li>
            </ul>
          </LegalSection>
        </LegalDocument>
      </MainContent>
      <Footer />
    </>
  );
}

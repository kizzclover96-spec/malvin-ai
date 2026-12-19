import React, { useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { ChevronDown } from 'lucide-react';

interface FaqItem {
  q: string;
  a: string;
}

interface FaqSection {
  heading: string;
  items: FaqItem[];
}

const SECTIONS: FaqSection[] = [
  { heading: 'Ale-X and Studio', items: [
    { q: 'What is Ale-X?', a: 'Ale-X is Malvin’s personalized, distributed AI system. A persistent identity connects your chosen role and preferences with specialized reasoning, speech and knowledge tools.' },
    { q: 'What can I use today?', a: 'Existing users can sign in to Studio, complete Basic verification and save supported preferences. Public registration is closed. Advanced modes and installation on physical devices remain restricted.' },
    { q: 'What works offline?', a: 'Basic commands and calculations are designed for offline use. The phone can run supported local models with the right resources. Web retrieval and cloud services require connectivity and authorization.' },
    { q: 'When does personal memory start?', a: 'Personal conversation memory requires successful transfer, secure phone pairing and local memory initialization. Saving settings alone does not start it.' },
  ] },
  { heading: 'Devices and upcoming features', items: [
    { q: 'Is NeuralSpine an implant?', a: 'No. The prototype is worn externally along the spine. It is designed for sensing and feedback. It has no clinical validation and should never guide medical or emergency decisions.' },
    { q: 'Does connecting a device allow remote control?', a: 'No. A preference is only a request. Sensitive actions require authorization, and live control remains locked.' },
    { q: 'Can I call Ale-X Live?', a: 'Calls are unavailable. Malvin Visual Embodiment will provide artificial visual representations for eligible adults. The development preview keeps media local and uses no Vins.' },
  ] },
];

const FAQ = () => {
  // One open item at a time within each section, tracked as "sectionIndex-itemIndex" keys.
  const [openKey, setOpenKey] = useState<string | null>('0-0');

  return (
    <>
      <Helmet>
        <title>FAQ | Malvin AI</title>
        <meta
          name="description"
          content="Availability, offline use, memory and access to Ale-X, NeuralSpine and Ale-X Live."
        />
        <link rel="canonical" href="https://malvinai.com/faq" />
      </Helmet>
      <div
        className="animate delay-1"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          minHeight: '100vh',
          width: '100%',
          padding: '40px 24px 80px 24px',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ maxWidth: '800px', width: '100%', textAlign: 'left' }}>
          <h2
            style={{
              fontSize: '3rem',
              fontWeight: 800,
              marginBottom: '12px',
              background: 'linear-gradient(90deg, #ffffff 50%, #a855f7 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            Frequently Asked Questions
          </h2>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 600, color: '#06b6d4', marginBottom: '40px' }}>
            A guide to Ale-X, Studio and the wearable prototype.
          </h3>

          {SECTIONS.map((section, sIdx) => (
            <div key={section.heading} style={{ marginBottom: '36px' }}>
              <h4
                style={{
                  fontSize: '1.3rem',
                  fontWeight: 700,
                  color: '#ffffff',
                  marginBottom: '14px',
                  paddingBottom: '10px',
                  borderBottom: '1px solid rgba(255,255,255,0.08)',
                }}
              >
                {section.heading}
              </h4>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {section.items.map((item, iIdx) => {
                  const key = `${sIdx}-${iIdx}`;
                  const isOpen = openKey === key;
                  return (
                    <div
                      key={key}
                      style={{
                        border: '1px solid rgba(255,255,255,0.08)',
                        borderRadius: '14px',
                        background: isOpen ? 'rgba(6,182,212,0.04)' : 'rgba(255,255,255,0.015)',
                        overflow: 'hidden',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenKey(isOpen ? null : key)}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '12px',
                          padding: '16px 18px',
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <span style={{ fontSize: '1rem', fontWeight: 700, color: isOpen ? '#06b6d4' : '#ffffff' }}>
                          {item.q}
                        </span>
                        <ChevronDown
                          size={18}
                          color={isOpen ? '#06b6d4' : 'rgba(255,255,255,0.4)'}
                          style={{ flexShrink: 0, transition: 'transform 0.2s ease', transform: isOpen ? 'rotate(180deg)' : 'none' }}
                        />
                      </button>
                      {isOpen && (
                        <p
                          style={{
                            margin: 0,
                            padding: '0 18px 18px 18px',
                            fontSize: '0.98rem',
                            lineHeight: 1.7,
                            color: 'rgba(255,255,255,0.7)',
                          }}
                        >
                          {item.a}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <div
            style={{
              background: 'rgba(6, 182, 212, 0.05)',
              borderLeft: '4px solid #06b6d4',
              padding: '18px 20px',
              borderRadius: '0 12px 12px 0',
              marginTop: '20px',
            }}
          >
            <p style={{ fontSize: '1rem', fontWeight: 600, color: '#ffffff', margin: 0 }}>
              Still have a question?
            </p>
            <p style={{ fontSize: '0.95rem', color: 'rgba(255,255,255,0.65)', margin: '6px 0 0' }}>
              Find Malvin’s contact details in the <a href="/impressum" style={{ color: "#67e8f9" }}>Impressum</a>.
            </p>
          </div>
        </div>
      </div>
    </>
  );
};

export default FAQ;

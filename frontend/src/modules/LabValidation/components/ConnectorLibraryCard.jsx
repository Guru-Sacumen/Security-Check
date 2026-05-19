import React from 'react';
import { useTheme } from '../../../contexts/ThemeContext';


const ConnectorLibraryCard = ({ system }) => {
 const { theme } = useTheme();
 const { id, name, category } = system;


 const getInitials = (name) => {
   return name
     .split(' ')
     .map((word) => word[0])
     .join('')
     .toUpperCase();
 };


 return (
   <div style={{
     background: theme === 'dark' ? '#1a1f2e' : '#ffffff',
     border: theme === 'dark' ? '1px solid #1e293b' : '1px solid #e2e8f0',
     borderRadius: '12px',
     padding: '16px',
     display: 'flex',
     alignItems: 'center',
     gap: '12px',
     transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
     cursor: 'pointer',
     position: 'relative',
     overflow: 'hidden'
   }}
   onMouseEnter={(e) => {
     e.currentTarget.style.transform = 'translateY(-2px)';
     e.currentTarget.style.boxShadow = theme === 'dark' 
       ? '0 8px 24px rgba(0, 180, 216, 0.2)' 
       : '0 8px 24px rgba(0, 180, 216, 0.15)';
     e.currentTarget.style.borderColor = 'rgba(0, 180, 216, 0.4)';
   }}
   onMouseLeave={(e) => {
     e.currentTarget.style.transform = 'translateY(0)';
     e.currentTarget.style.boxShadow = 'none';
     e.currentTarget.style.borderColor = theme === 'dark' ? '#1e293b' : '#e2e8f0';
   }}
   >
     <div style={{
       width: '38px', height: '38px', borderRadius: '50%',
       background: '#6366f1', color: '#fff',
       display: 'flex', alignItems: 'center', justifyContent: 'center',
       fontWeight: '700', fontSize: '13px', flexShrink: 0,
     }}>
       {getInitials(name)}
     </div>


     <div style={{ flex: 1, minWidth: 0 }}>
       <div style={{
         fontWeight: '700', fontSize: '14px',
         color: theme === 'dark' ? '#ffffff' : '#0f172a',
         whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
       }}>
         {name}
       </div>
       <span style={{
         fontSize: '11px', fontWeight: '600',
         color: theme === 'dark' ? '#94a3b8' : '#64748b',
         background: theme === 'dark' ? '#0f1117' : '#f1f5f9',
         padding: '2px 8px',
         borderRadius: '20px',
         border: theme === 'dark' ? '1px solid #1e293b' : '1px solid #e2e8f0',
         display: 'inline-block', marginTop: '4px',
       }}>
         {category}
       </span>
     </div>
   </div>
 );
};


export default ConnectorLibraryCard;
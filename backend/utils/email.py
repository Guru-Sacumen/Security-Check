"""Email utility functions"""
import os
import logging
import smtplib
from email.message import EmailMessage
from typing import List
import threading

logger = logging.getLogger(__name__)

# Email configuration
SMTP_HOST = os.getenv("SMTP_HOST")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER")
SMTP_PASS = os.getenv("SMTP_PASS")
FROM_ADDR = os.getenv("FROM_ADDR", "no-reply@connectx.local")


def send_email(to: str, subject: str, body: str):
    """Send email notification or log to console if SMTP not configured"""
    if not SMTP_HOST:
        # fallback to console
        logger.info(f"[email disabled] to={to} subject={subject}\n{body}")
        return
    
    msg = EmailMessage()
    msg["From"] = FROM_ADDR
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
        server.starttls()
        if SMTP_USER and SMTP_PASS:
            server.login(SMTP_USER, SMTP_PASS)
        server.send_message(msg)


def _send_emails_batch(recipients: List[str], subject: str, body: str):
    """Internal function to send emails in batch with single SMTP connection"""
    if not SMTP_HOST:
        for recipient in recipients:
            logger.info(f"[email disabled] to={recipient} subject={subject}\n{body}")
        return
    
    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
            server.starttls()
            if SMTP_USER and SMTP_PASS:
                server.login(SMTP_USER, SMTP_PASS)
            
            for recipient in recipients:
                msg = EmailMessage()
                msg["From"] = FROM_ADDR
                msg["To"] = recipient
                msg["Subject"] = subject
                msg.set_content(body)
                server.send_message(msg)
                logger.info(f"Email sent to {recipient}: {subject}")
    except Exception as e:
        logger.error(f"Batch email send failed: {e}")


def send_email_async(recipients: List[str], subject: str, body: str):
    """Send emails asynchronously in background thread to avoid blocking API response"""
    if not recipients:
        return
    
    # Start background thread to send emails
    thread = threading.Thread(
        target=_send_emails_batch,
        args=(recipients, subject, body),
        daemon=True
    )
    thread.start()


def _send_html_emails_batch(recipients: List[str], subject: str, text_body: str, html_body: str):
    """Internal function to send multipart (text+html) emails in batch."""
    if not SMTP_HOST:
        for recipient in recipients:
            logger.info(f"[email disabled] to={recipient} subject={subject}\n{text_body}")
        return

    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
            server.starttls()
            if SMTP_USER and SMTP_PASS:
                server.login(SMTP_USER, SMTP_PASS)

            for recipient in recipients:
                msg = EmailMessage()
                msg["From"] = FROM_ADDR
                msg["To"] = recipient
                msg["Subject"] = subject
                msg.set_content(text_body)
                msg.add_alternative(html_body, subtype="html")
                server.send_message(msg)
                logger.info(f"HTML email sent to {recipient}: {subject}")
    except Exception as e:
        logger.error(f"Batch HTML email send failed: {e}")


def send_html_email_async(recipients: List[str], subject: str, text_body: str, html_body: str):
    """Send HTML (multipart) emails asynchronously in a background thread."""
    if not recipients:
        return

    thread = threading.Thread(
        target=_send_html_emails_batch,
        args=(recipients, subject, text_body, html_body),
        daemon=True,
    )
    thread.start()

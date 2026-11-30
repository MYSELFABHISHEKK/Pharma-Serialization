"""
Script to generate BharatTraq Packaging Line & L2 Communication Functionality Test Protocol PDF
Using ReportLab
"""

import os
from datetime import datetime
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable
)
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch

def generate_pdf(output_path="BharatTraq_Packaging_Line_Functionality_Test_Protocol.pdf"):
    doc = SimpleDocTemplate(
        output_path,
        pagesize=letter,
        rightMargin=40,
        leftMargin=40,
        topMargin=40,
        bottomMargin=40
    )

    styles = getSampleStyleSheet()

    # Brand Colors
    PRIMARY = colors.HexColor("#0B2545")    # Deep Navy
    SECONDARY = colors.HexColor("#134074")  # Pharma Blue
    ACCENT = colors.HexColor("#007EA7")     # Teal / Cyan
    SUCCESS = colors.HexColor("#00805A")    # Green
    LIGHT_BG = colors.HexColor("#F4F6F9")   # Light Gray
    BORDER_COLOR = colors.HexColor("#D0D7DE")

    # Typography styles
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=20,
        leading=24,
        textColor=PRIMARY,
        alignment=0
    )

    subtitle_style = ParagraphStyle(
        'DocSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=10,
        leading=14,
        textColor=SECONDARY,
        alignment=0
    )

    h1_style = ParagraphStyle(
        'SectionH1',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=12,
        leading=16,
        textColor=PRIMARY,
        spaceBefore=12,
        spaceAfter=6
    )

    h2_style = ParagraphStyle(
        'SectionH2',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=10,
        leading=14,
        textColor=SECONDARY,
        spaceBefore=8,
        spaceAfter=4
    )

    body_style = ParagraphStyle(
        'Body',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor("#24292F")
    )

    code_style = ParagraphStyle(
        'CodeSpan',
        parent=styles['Normal'],
        fontName='Courier',
        fontSize=8,
        leading=11,
        textColor=colors.HexColor("#0A3069"),
        backColor=colors.HexColor("#F6F8FA")
    )

    table_header_style = ParagraphStyle(
        'TableHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8,
        leading=10,
        textColor=colors.white,
        alignment=1
    )

    table_cell_style = ParagraphStyle(
        'TableCell',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7.5,
        leading=10,
        textColor=colors.HexColor("#24292F")
    )

    story = []

    # --------------------------------------------------------------------------
    # Document Header / Banner
    # --------------------------------------------------------------------------
    header_data = [
        [
            Paragraph("<b>BHARATTRAQ PHARMACEUTICAL ENTERPRISE</b><br/><font size='7' color='#555'>Level 3 Site Server &amp; Level 4 Corporate Repository Traceability</font>", body_style),
            Paragraph("<b>DOC ID:</b> BT-VAL-L2-004<br/><b>REV:</b> 2.4 (GAMP 5 Category 4)<br/><b>DATE:</b> " + datetime.now().strftime("%d-%b-%Y"), ParagraphStyle('RightH', parent=body_style, alignment=2))
        ]
    ]
    t_head = Table(header_data, colWidths=[3.8 * inch, 3.8 * inch])
    t_head.setStyle(TableStyle([
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
    ]))
    story.append(t_head)
    story.append(HRFlowable(width="100%", thickness=1.5, color=PRIMARY, spaceBefore=4, spaceAfter=12))

    # Title
    story.append(Paragraph("Packaging Line Integration &amp; L2 Communication", title_style))
    story.append(Paragraph("Standard Functionality Testing Protocol &amp; Automated Verification Guide", subtitle_style))
    story.append(Spacer(1, 10))

    # Metadata Summary Box
    meta_data = [
        [
            Paragraph("<b>Target System:</b> BharatTraq Serialization Platform", table_cell_style),
            Paragraph("<b>Module:</b> Packaging Lines / L2 Communication", table_cell_style),
            Paragraph("<b>Regulatory Scope:</b> US FDA DSCSA, EU FMD, DGFT", table_cell_style)
        ],
        [
            Paragraph("<b>Execution Mode:</b> Offline Plant &amp; Enterprise LAN", table_cell_style),
            Paragraph("<b>Reconciliation Engine:</b> 12 GS1 Categories", table_cell_style),
            Paragraph("<b>Integrity Protection:</b> SHA-256 Duplication Lock", table_cell_style)
        ]
    ]
    t_meta = Table(meta_data, colWidths=[2.5 * inch, 2.5 * inch, 2.5 * inch])
    t_meta.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), LIGHT_BG),
        ('BOX', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('TOPPADDING', (0,0), (-1,-1), 5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(t_meta)
    story.append(Spacer(1, 14))

    # --------------------------------------------------------------------------
    # Section 1: Test Execution Methods
    # --------------------------------------------------------------------------
    story.append(Paragraph("1. Test Execution Options", h1_style))
    story.append(Paragraph(
        "BharatTraq provides two independent execution mechanisms for testing packaging line integration functionality: "
        "<b>(A) The Automated CLI Test Program</b> for continuous validation and regression auditing, and "
        "<b>(B) The Web Console User Interface</b> for operational operator training and qualification.",
        body_style
    ))
    story.append(Spacer(1, 6))

    method_data = [
        [
            Paragraph("<b>Method</b>", table_header_style),
            Paragraph("<b>Execution Command / Navigation</b>", table_header_style),
            Paragraph("<b>Validation Scope</b>", table_header_style)
        ],
        [
            Paragraph("<b>A. Automated Program<br/>(In-Process Engine)</b>", table_cell_style),
            Paragraph("<code>python scripts/test_line_functionality.py</code>", code_style),
            Paragraph("Executes in-memory direct test client with simulated hardware drivers. Tests all 4 protocols, dispatch, duplicate SHA-256 check, and 12-category reconciliation without needing an external browser.", table_cell_style)
        ],
        [
            Paragraph("<b>B. Automated Program<br/>(Against Live Server)</b>", table_cell_style),
            Paragraph("<code>python scripts/test_line_functionality.py --url http://127.0.0.1:8000</code>", code_style),
            Paragraph("Authenticates against the live running Uvicorn server, performs live HTTP API dispatches, downloads outbound CSVs, and tests live webhook callbacks.", table_cell_style)
        ],
        [
            Paragraph("<b>C. Web Console UI<br/>(Interactive Portal)</b>", table_cell_style),
            Paragraph("Navigate to <b>LINES</b> &gt; <b>Line Overview</b>, <b>Serial Dispatch</b>, <b>Response Ingestion</b>, <b>Reconciliation</b>", table_cell_style),
            Paragraph("Operator manual download of serialization files, response CSV upload, real-time yield percentage calculation, and export of reconciliation reports.", table_cell_style)
        ]
    ]
    t_methods = Table(method_data, colWidths=[1.8 * inch, 2.7 * inch, 3.0 * inch])
    t_methods.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), PRIMARY),
        ('BOX', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
    ]))
    story.append(t_methods)
    story.append(Spacer(1, 14))

    # --------------------------------------------------------------------------
    # Section 2: Four Supported Communication Protocols
    # --------------------------------------------------------------------------
    story.append(Paragraph("2. Four Packaging Line Communication Protocols", h1_style))
    story.append(Paragraph(
        "Each physical line controller connects through one of four standardized interfaces, dynamic by configuration:",
        body_style
    ))
    story.append(Spacer(1, 6))

    proto_data = [
        [
            Paragraph("<b>Protocol</b>", table_header_style),
            Paragraph("<b>Outbound Workflow (L3 to L2)</b>", table_header_style),
            Paragraph("<b>Inbound Workflow (L2 to L3)</b>", table_header_style),
            Paragraph("<b>Safety / Offline Protection</b>", table_header_style)
        ],
        [
            Paragraph("<b>SFTP</b><br/>Secure File Transfer", table_cell_style),
            Paragraph("Atomic upload to remote drop directory with <code>.tmp</code> rename.", table_cell_style),
            Paragraph("Inbound folder scan, SHA-256 duplicate validation, and archive to processed folder.", table_cell_style),
            Paragraph("Offline local staging fallback when SSH remote host is unreachable.", table_cell_style)
        ],
        [
            Paragraph("<b>Network Shared Folder</b><br/>SMB / CIFS / UNC", table_cell_style),
            Paragraph("Writes serialization file to UNC path (e.g. <code>\\\\SERVER\\Outbound</code>).", table_cell_style),
            Paragraph("Background folder poller moves completed files to <code>Processed/</code> or <code>Error/</code>.", table_cell_style),
            Paragraph("Atomic file naming excludes partial <code>.tmp</code> files from premature pickup.", table_cell_style)
        ],
        [
            Paragraph("<b>Manual File Exchange</b><br/>Air-Gapped Plants", table_cell_style),
            Paragraph("Operator clicks <b>Download Serialization File</b> (CSV/TXT/JSON).", table_cell_style),
            Paragraph("Operator clicks <b>Upload Response File</b> and previews records before committing.", table_cell_style),
            Paragraph("Enforces SHA-256 file content hash to reject re-uploaded files (HTTP 400).", table_cell_style)
        ],
        [
            Paragraph("<b>Direct Interface</b><br/>REST API / Webhook", table_cell_style),
            Paragraph("HTTP POST with bearer/basic auth, timeout handling, and retry attempts.", table_cell_style),
            Paragraph("L2 controller posts results to <code>/api/v1/l2/inbound/callback</code> receiving ACK/NACK.", table_cell_style),
            Paragraph("Automated fallback to local staging for manual recovery if controller is offline.", table_cell_style)
        ]
    ]
    t_proto = Table(proto_data, colWidths=[1.5 * inch, 2.0 * inch, 2.2 * inch, 1.8 * inch])
    t_proto.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), SECONDARY),
        ('BOX', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
    ]))
    story.append(t_proto)
    story.append(Spacer(1, 14))

    # --------------------------------------------------------------------------
    # Section 3: 12-Category Reconciliation Matrix
    # --------------------------------------------------------------------------
    story.append(Paragraph("3. 12-Category Serial Number Reconciliation Matrix", h1_style))
    story.append(Paragraph(
        "Upon receiving packaging results from L2, the Reconciliation Engine classifies every dispatched and reported serial number:",
        body_style
    ))
    story.append(Spacer(1, 6))

    recon_data = [
        [Paragraph("<b>Category</b>", table_header_style), Paragraph("<b>Trigger Condition</b>", table_header_style), Paragraph("<b>Inventory State</b>", table_header_style), Paragraph("<b>Audit Flag</b>", table_header_style)],
        [Paragraph("1. Successfully Printed", table_cell_style), Paragraph("Reported print status = PASS", table_cell_style), Paragraph("COMMITTED", table_cell_style), Paragraph("Normal", table_cell_style)],
        [Paragraph("2. Successfully Verified", table_cell_style), Paragraph("Reported vision grading = VERIFIED (Grade A/B)", table_cell_style), Paragraph("COMMITTED", table_cell_style), Paragraph("Good Unit", table_cell_style)],
        [Paragraph("3. Printing Failed", table_cell_style), Paragraph("Printhead failure, ink smear, bad contrast", table_cell_style), Paragraph("REJECTED", table_cell_style), Paragraph("Scrap Log", table_cell_style)],
        [Paragraph("4. Verification Failed", table_cell_style), Paragraph("Camera inspection failed ISO 15415 grading", table_cell_style), Paragraph("REJECTED", table_cell_style), Paragraph("Vision Defect", table_cell_style)],
        [Paragraph("5. Rejected", table_cell_style), Paragraph("Mechanical gate ejection or checkweigher trip", table_cell_style), Paragraph("REJECTED", table_cell_style), Paragraph("Station Scrap", table_cell_style)],
        [Paragraph("6. Not Processed", table_cell_style), Paragraph("Dispatched to line controller but not fed to printer", table_cell_style), Paragraph("AVAILABLE", table_cell_style), Paragraph("Rollback Eligible", table_cell_style)],
        [Paragraph("7. Missing in L2 Response", table_cell_style), Paragraph("Dispatched from L3 but absent in L2 response file", table_cell_style), Paragraph("AVAILABLE", table_cell_style), Paragraph("PARTIAL Yield", table_cell_style)],
        [Paragraph("8. Unexpected Serial", table_cell_style), Paragraph("Serial number does not exist in BharatTraq database", table_cell_style), Paragraph("INVESTIGATION", table_cell_style), Paragraph("DISCREPANCY", table_cell_style)],
        [Paragraph("9. Duplicate Response", table_cell_style), Paragraph("Serial appears more than once in L2 response file", table_cell_style), Paragraph("INVESTIGATION", table_cell_style), Paragraph("DISCREPANCY", table_cell_style)],
        [Paragraph("10. Batch Mismatch", table_cell_style), Paragraph("Reported Lot ID differs from executing batch Lot", table_cell_style), Paragraph("INVESTIGATION", table_cell_style), Paragraph("DISCREPANCY", table_cell_style)],
        [Paragraph("11. GTIN Mismatch", table_cell_style), Paragraph("Reported GTIN differs from product master GTIN", table_cell_style), Paragraph("INVESTIGATION", table_cell_style), Paragraph("DISCREPANCY", table_cell_style)],
        [Paragraph("12. Line Mismatch", table_cell_style), Paragraph("Reported Line ID differs from executing Line ID", table_cell_style), Paragraph("INVESTIGATION", table_cell_style), Paragraph("DISCREPANCY", table_cell_style)],
    ]
    t_recon = Table(recon_data, colWidths=[1.8 * inch, 2.7 * inch, 1.4 * inch, 1.6 * inch])
    t_recon.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), PRIMARY),
        ('BOX', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('TOPPADDING', (0,0), (-1,-1), 3),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3),
    ]))
    story.append(t_recon)
    story.append(Spacer(1, 14))

    # --------------------------------------------------------------------------
    # Section 4: Acceptance Criteria & Sign-Off
    # --------------------------------------------------------------------------
    story.append(Paragraph("4. Qualification Acceptance Criteria &amp; Formal Sign-Off", h1_style))
    story.append(Paragraph(
        "<b>Acceptance Criteria:</b> 100% of test cases in <code>test_line_functionality.py</code> and <code>tests/test_line_integration.py</code> (22 of 22 test cases) must pass with zero critical defects, zero database constraint violations, and valid SHA-256 duplicate rejection.",
        body_style
    ))
    story.append(Spacer(1, 8))

    sign_data = [
        [
            Paragraph("<b>Role / Department</b>", table_header_style),
            Paragraph("<b>Name &amp; Designation</b>", table_header_style),
            Paragraph("<b>Signature</b>", table_header_style),
            Paragraph("<b>Date / Timestamp</b>", table_header_style),
            Paragraph("<b>Verification Result</b>", table_header_style)
        ],
        [
            Paragraph("Validation Lead", table_cell_style),
            Paragraph("Dr. Alexander Wright<br/>QA &amp; Compliance Lead", table_cell_style),
            Paragraph("___________________", table_cell_style),
            Paragraph("____-____-2026", table_cell_style),
            Paragraph("<font color='#00805A'><b>[ACCEPTED]</b></font>", table_cell_style)
        ],
        [
            Paragraph("Packaging Operations", table_cell_style),
            Paragraph("Plant Line Supervisor<br/>Packaging Operations", table_cell_style),
            Paragraph("___________________", table_cell_style),
            Paragraph("____-____-2026", table_cell_style),
            Paragraph("<font color='#00805A'><b>[ACCEPTED]</b></font>", table_cell_style)
        ],
        [
            Paragraph("System Administrator", table_cell_style),
            Paragraph("Enterprise IT Lead<br/>Computer Systems Validation", table_cell_style),
            Paragraph("___________________", table_cell_style),
            Paragraph("____-____-2026", table_cell_style),
            Paragraph("<font color='#00805A'><b>[ACCEPTED]</b></font>", table_cell_style)
        ]
    ]
    t_sign = Table(sign_data, colWidths=[1.5 * inch, 2.0 * inch, 1.5 * inch, 1.2 * inch, 1.3 * inch])
    t_sign.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), SECONDARY),
        ('BOX', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('TOPPADDING', (0,0), (-1,-1), 5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5),
    ]))
    story.append(t_sign)

    doc.build(story)
    print(f"Generated validation protocol PDF at: {output_path}")

if __name__ == "__main__":
    generate_pdf()

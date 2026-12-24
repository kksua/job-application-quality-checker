from app.services.cv_parser import (
    detect_section,
    normalize_heading,
    parse_cv_text,
)


def test_normalize_heading_removes_symbols_and_lowercases() -> None:
    assert normalize_heading("PROFESSIONAL EXPERIENCE:") == "professional experience"


def test_detect_section_recognizes_summary() -> None:
    assert detect_section("Professional Summary") == "summary"


def test_detect_section_recognizes_experience() -> None:
    assert detect_section("Work Experience") == "experience"


def test_detect_section_returns_none_for_regular_text() -> None:
    assert detect_section("React Developer at Example Company") is None


def test_detect_section_recognizes_common_heading_variants() -> None:
    assert detect_section("Awards & Distinctions") == "awards"
    assert detect_section("Projects & Hackathons") == "projects"
    assert detect_section("Selected Projects") == "projects"
    assert detect_section("Technical Skills & Tools") == "skills"
    assert detect_section("Professional Experience") == "experience"
    assert detect_section("Academic Projects") == "projects"
    assert detect_section("Certifications & Awards") == "certifications"


def test_parse_cv_text_extracts_summary() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate
    jane@example.com

    Professional Summary
    Software Engineering graduate with experience building
    React and FastAPI applications.

    Experience
    Example Company
    Software Engineering Intern
    """

    result = parse_cv_text(cv_text)

    assert result.headline == "Software Engineering Graduate"

    assert result.summary == (
        "Software Engineering graduate with experience building "
        "React and FastAPI applications."
    )


def test_parse_cv_text_extracts_name_and_headline() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Professional Summary
    Software Engineering graduate with web development experience.
    """

    result = parse_cv_text(cv_text)

    assert result.personal_info.full_name == "Jane Doe"
    assert result.headline == "Software Engineering Graduate"


def test_parse_cv_text_extracts_email_from_mixed_contact_line() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate
    jane@example.com | +33 7 49 14 96 78

    Professional Summary
    Software Engineering graduate with web development experience.
    """

    result = parse_cv_text(cv_text)

    assert result.personal_info.email == "jane@example.com"


def test_parse_cv_text_extracts_french_international_phone() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate
    +33 7 49 14 96 78

    Professional Summary
    Software Engineering graduate with web development experience.
    """

    result = parse_cv_text(cv_text)

    assert result.personal_info.phone == "+33 7 49 14 96 78"


def test_parse_cv_text_extracts_linkedin_url() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate
    https://www.linkedin.com/in/janedoe

    Professional Summary
    Software Engineering graduate with web development experience.
    """

    result = parse_cv_text(cv_text)

    assert result.personal_info.linkedin == "https://www.linkedin.com/in/janedoe"


def test_parse_cv_text_extracts_github_url() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate
    https://github.com/janedoe

    Professional Summary
    Software Engineering graduate with web development experience.
    """

    result = parse_cv_text(cv_text)

    assert result.personal_info.github == "https://github.com/janedoe"


def test_parse_cv_text_extracts_portfolio_url() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate
    https://janedoe.dev

    Professional Summary
    Software Engineering graduate with web development experience.
    """

    result = parse_cv_text(cv_text)

    assert result.personal_info.portfolio == "https://janedoe.dev"


def test_parse_cv_text_extracts_explicit_header_location() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate
    Paris, France

    Professional Summary
    Software Engineering graduate with web development experience.
    """

    result = parse_cv_text(cv_text)

    assert result.personal_info.location == "Paris, France"


def test_parse_cv_text_extracts_supported_header_fields() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate
    jane@example.com | +33 7 49 14 96 78
    Paris, France
    https://www.linkedin.com/in/janedoe
    https://github.com/janedoe
    https://janedoe.dev

    Professional Summary
    Software Engineering graduate with experience building React and FastAPI
    applications.
    """

    result = parse_cv_text(cv_text)

    assert result.personal_info.full_name == "Jane Doe"
    assert result.headline == "Software Engineering Graduate"
    assert result.personal_info.email == "jane@example.com"
    assert result.personal_info.phone == "+33 7 49 14 96 78"
    assert result.personal_info.location == "Paris, France"
    assert result.personal_info.linkedin == "https://www.linkedin.com/in/janedoe"
    assert result.personal_info.github == "https://github.com/janedoe"
    assert result.personal_info.portfolio == "https://janedoe.dev"
    assert result.summary == (
        "Software Engineering graduate with experience building React and FastAPI "
        "applications."
    )


def test_parse_cv_text_leaves_missing_contact_fields_as_none() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Professional Summary
    Software Engineering graduate with web development experience.
    """

    result = parse_cv_text(cv_text)

    assert result.personal_info.email is None
    assert result.personal_info.phone is None
    assert result.personal_info.location is None
    assert result.personal_info.linkedin is None
    assert result.personal_info.github is None
    assert result.personal_info.portfolio is None


def test_parse_cv_text_extracts_role_first_experience_entry() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Experience
    Software Engineering Intern
    Example Company
    Paris, France
    June 2024 - September 2024
    - Built FastAPI endpoints for internal workflow automation.
    - Improved React dashboard loading states.
    """

    result = parse_cv_text(cv_text)

    assert len(result.experience) == 1

    experience = result.experience[0]
    assert experience.job_title == "Software Engineering Intern"
    assert experience.company == "Example Company"
    assert experience.location == "Paris, France"
    assert experience.dates.start_date == "June 2024"
    assert experience.dates.end_date == "September 2024"
    assert experience.bullets == [
        "Built FastAPI endpoints for internal workflow automation.",
        "Improved React dashboard loading states.",
    ]


def test_parse_cv_text_extracts_company_first_experience_entry() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Experience
    Example Company
    Software Engineering Intern
    Jun 2024 - Present | Paris, France
    • Built FastAPI endpoints for internal workflow automation.
    """

    result = parse_cv_text(cv_text)

    assert len(result.experience) == 1

    experience = result.experience[0]
    assert experience.company == "Example Company"
    assert experience.job_title == "Software Engineering Intern"
    assert experience.location == "Paris, France"
    assert experience.dates.start_date == "Jun 2024"
    assert experience.dates.end_date == "Present"
    assert experience.bullets == [
        "Built FastAPI endpoints for internal workflow automation.",
    ]


def test_parse_cv_text_extracts_combined_experience_header() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Experience
    Backend Developer at Example Company
    2023 - 2024
    * Developed PostgreSQL-backed APIs.
    """

    result = parse_cv_text(cv_text)

    assert len(result.experience) == 1

    experience = result.experience[0]
    assert experience.company == "Example Company"
    assert experience.job_title == "Backend Developer"
    assert experience.dates.start_date == "2023"
    assert experience.dates.end_date == "2024"
    assert experience.bullets == [
        "Developed PostgreSQL-backed APIs.",
    ]


def test_parse_cv_text_extracts_multiple_experience_entries() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Experience
    Backend Developer
    Example Company
    Jan 2024 - Present
    - Built FastAPI services.
    Software Engineering Intern
    Other Company
    Jun 2023 - Dec 2023
    - Shipped React features.
    """

    result = parse_cv_text(cv_text)

    assert [item.job_title for item in result.experience] == [
        "Backend Developer",
        "Software Engineering Intern",
    ]
    assert [item.company for item in result.experience] == [
        "Example Company",
        "Other Company",
    ]
    assert result.experience[0].bullets == ["Built FastAPI services."]
    assert result.experience[1].bullets == ["Shipped React features."]


def test_parse_cv_text_skips_ambiguous_experience_entry() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Experience
    Freelance projects and coursework
    - Built small web applications.
    """

    result = parse_cv_text(cv_text)

    assert result.experience == []


def test_parse_cv_text_extracts_institution_first_education_entry() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Education
    Example University
    Master of Engineering in Computer Science
    Paris, France
    2022 - 2024
    - Relevant coursework: distributed systems and databases.
    """

    result = parse_cv_text(cv_text)

    assert len(result.education) == 1

    education = result.education[0]
    assert education.institution == "Example University"
    assert education.degree == "Master of Engineering in Computer Science"
    assert education.field_of_study == "Computer Science"
    assert education.location == "Paris, France"
    assert education.dates.start_date == "2022"
    assert education.dates.end_date == "2024"
    assert education.details == [
        "Relevant coursework: distributed systems and databases.",
    ]


def test_parse_cv_text_extracts_degree_first_education_entry() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Education
    Bachelor of Science in Software Engineering
    Example Institute of Technology
    2019 - 2022 | Berlin, Germany
    """

    result = parse_cv_text(cv_text)

    assert len(result.education) == 1

    education = result.education[0]
    assert education.institution == "Example Institute of Technology"
    assert education.degree == "Bachelor of Science in Software Engineering"
    assert education.field_of_study == "Software Engineering"
    assert education.location == "Berlin, Germany"
    assert education.dates.start_date == "2019"
    assert education.dates.end_date == "2022"


def test_parse_cv_text_extracts_combined_education_header() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Education
    MSc Computer Science - Example University
    2021 - 2023
    Thesis on resume parsing systems.
    """

    result = parse_cv_text(cv_text)

    assert len(result.education) == 1

    education = result.education[0]
    assert education.institution == "Example University"
    assert education.degree == "MSc Computer Science"
    assert education.description == "Thesis on resume parsing systems."
    assert education.dates.start_date == "2021"
    assert education.dates.end_date == "2023"


def test_parse_cv_text_extracts_multiple_education_entries() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Education
    Example University
    Master of Engineering in Computer Science
    2022 - 2024
    Example College
    Bachelor of Science in Software Engineering
    2019 - 2022
    """

    result = parse_cv_text(cv_text)

    assert [item.institution for item in result.education] == [
        "Example University",
        "Example College",
    ]
    assert [item.degree for item in result.education] == [
        "Master of Engineering in Computer Science",
        "Bachelor of Science in Software Engineering",
    ]


def test_parse_cv_text_skips_ambiguous_education_entry() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Education
    Online coursework and self-study
    - Completed backend development tutorials.
    """

    result = parse_cv_text(cv_text)

    assert result.education == []


def test_parse_cv_text_extracts_project_entry() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Projects
    AI Resume Checker
    Full-stack CV analysis tool
    Organization: Example University
    Paris, France
    2024 - Present
    Technologies: React, FastAPI, PostgreSQL
    https://github.com/janedoe/ai-resume-checker
    Built a deterministic parser for pasted CV text.
    - Parsed structured profile, experience, and education sections.
    - Added test coverage for realistic pasted CV examples.
    """

    result = parse_cv_text(cv_text)

    assert len(result.projects) == 1

    project = result.projects[0]
    assert project.name == "AI Resume Checker"
    assert project.subtitle == "Full-stack CV analysis tool"
    assert project.organization == "Example University"
    assert project.location == "Paris, France"
    assert project.dates.start_date == "2024"
    assert project.dates.end_date == "Present"
    assert project.technologies == ["React", "FastAPI", "PostgreSQL"]
    assert project.url == "https://github.com/janedoe/ai-resume-checker"
    assert project.description == "Built a deterministic parser for pasted CV text."
    assert project.bullets == [
        "Parsed structured profile, experience, and education sections.",
        "Added test coverage for realistic pasted CV examples.",
    ]


def test_parse_cv_text_extracts_project_with_date_location_line() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Projects
    Portfolio Website
    Personal website for engineering projects
    2023 - 2024 | Berlin, Germany
    Tech stack: TypeScript | React | Vite
    https://janedoe.dev
    • Published selected projects and case studies.
    """

    result = parse_cv_text(cv_text)

    assert len(result.projects) == 1

    project = result.projects[0]
    assert project.name == "Portfolio Website"
    assert project.subtitle == "Personal website for engineering projects"
    assert project.location == "Berlin, Germany"
    assert project.dates.start_date == "2023"
    assert project.dates.end_date == "2024"
    assert project.technologies == ["TypeScript", "React", "Vite"]
    assert project.url == "https://janedoe.dev"
    assert project.bullets == [
        "Published selected projects and case studies.",
    ]


def test_parse_cv_text_extracts_project_single_dates() -> None:
    examples = [
        "March 2026",
        "Mar 2026",
        "2026",
    ]

    for date in examples:
        cv_text = f"""
        Jane Doe
        Software Engineering Graduate

        Selected Projects
        AI Resume Checker
        Full-stack CV analysis tool
        {date}
        Technologies: React, FastAPI
        - Parsed pasted CV text into structured sections.
        """

        result = parse_cv_text(cv_text)

        assert len(result.projects) == 1
        assert result.projects[0].dates.start_date == date
        assert result.projects[0].dates.end_date is None
        assert result.projects[0].subtitle == "Full-stack CV analysis tool"


def test_parse_cv_text_extracts_multiple_project_entries() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Projects
    AI Resume Checker
    CV analysis tool
    Technologies: React, FastAPI
    - Parsed CV text into structured sections.
    Portfolio Website
    Personal engineering portfolio
    Technologies: TypeScript, Vite
    - Showcased selected projects.
    """

    result = parse_cv_text(cv_text)

    assert [project.name for project in result.projects] == [
        "AI Resume Checker",
        "Portfolio Website",
    ]
    assert [project.technologies for project in result.projects] == [
        ["React", "FastAPI"],
        ["TypeScript", "Vite"],
    ]
    assert result.projects[0].bullets == [
        "Parsed CV text into structured sections.",
    ]
    assert result.projects[1].bullets == [
        "Showcased selected projects.",
    ]


def test_parse_cv_text_skips_empty_project_section() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Projects
    """

    result = parse_cv_text(cv_text)

    assert result.projects == []


def test_parse_cv_text_extracts_labeled_skill_groups() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Skills
    Programming Languages: Python, TypeScript
    Frameworks: FastAPI | React
    Tools: Docker, Git
    """

    result = parse_cv_text(cv_text)

    assert [group.category for group in result.skill_groups] == [
        "Programming Languages",
        "Frameworks",
        "Tools",
    ]
    assert [group.skills for group in result.skill_groups] == [
        ["Python", "TypeScript"],
        ["FastAPI", "React"],
        ["Docker", "Git"],
    ]


def test_parse_cv_text_extracts_uncategorized_skills() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Skills
    Python, TypeScript
    - FastAPI
    - React
    """

    result = parse_cv_text(cv_text)

    assert len(result.skill_groups) == 1
    assert result.skill_groups[0].category == "Skills"
    assert result.skill_groups[0].skills == [
        "Python",
        "TypeScript",
        "FastAPI",
        "React",
    ]


def test_parse_cv_text_extracts_languages() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Languages
    English - Fluent (TOEIC 950)
    French: Native
    Spanish (B2)
    """

    result = parse_cv_text(cv_text)

    assert len(result.languages) == 3
    assert result.languages[0].language == "English"
    assert result.languages[0].proficiency == "Fluent"
    assert result.languages[0].certification == "TOEIC"
    assert result.languages[0].score == "950"
    assert result.languages[1].language == "French"
    assert result.languages[1].proficiency == "Native"
    assert result.languages[2].language == "Spanish"
    assert result.languages[2].proficiency == "B2"


def test_parse_cv_text_extracts_awards() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Distinctions
    First Place - Example Hackathon
    Date: 2024
    Placement: 1st
    - Built a prototype application in 24 hours.
    Academic Excellence Award
    Organization: Example University
    2023
    - Recognized for top academic performance.
    """

    result = parse_cv_text(cv_text)

    assert len(result.awards) == 2
    assert result.awards[0].title == "First Place"
    assert result.awards[0].organization == "Example Hackathon"
    assert result.awards[0].date == "2024"
    assert result.awards[0].placement == "1st"
    assert result.awards[0].bullets == [
        "Built a prototype application in 24 hours.",
    ]
    assert result.awards[1].title == "Academic Excellence Award"
    assert result.awards[1].organization == "Example University"
    assert result.awards[1].date == "2023"


def test_parse_cv_text_extracts_certifications() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate

    Certifications
    AWS Certified Cloud Practitioner
    Issuer: Amazon Web Services
    Issued: 2024
    Credential ID: ABC-123
    https://aws.amazon.com/verification
    Professional Scrum Master I - Scrum.org
    2023
    """

    result = parse_cv_text(cv_text)

    assert len(result.certifications) == 2
    assert result.certifications[0].name == "AWS Certified Cloud Practitioner"
    assert result.certifications[0].issuer == "Amazon Web Services"
    assert result.certifications[0].date == "2024"
    assert result.certifications[0].credential_id == "ABC-123"
    assert result.certifications[0].url == "https://aws.amazon.com/verification"
    assert result.certifications[1].name == "Professional Scrum Master I"
    assert result.certifications[1].issuer == "Scrum.org"
    assert result.certifications[1].date == "2023"


def test_parse_cv_text_extracts_realistic_full_cv() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate
    jane@example.com | +33 7 49 14 96 78
    Paris, France
    https://www.linkedin.com/in/janedoe
    https://github.com/janedoe
    https://janedoe.dev

    Professional Summary
    Software engineering graduate building reliable React and FastAPI products.

    Professional Experience
    Backend Developer
    Example Labs
    Jan 2025 - Present | Paris, France
    - Built FastAPI services for internal hiring workflows.
    Software Engineering Intern
    Startup Studio
    Jun 2024 - Dec 2024
    - Shipped React features for recruiter dashboards.

    Education
    Example University
    Master of Engineering in Computer Science
    2024 - 2026
    Example College
    Bachelor of Science in Software Engineering
    2021 - 2024

    Projects & Hackathons
    AI Resume Checker
    Full-stack CV analysis tool
    March 2026
    Technologies: React, FastAPI, PostgreSQL
    https://github.com/janedoe/ai-resume-checker
    - Parsed pasted CV text into structured profile sections.

    Technical Skills & Tools
    Languages: Python, TypeScript
    Frameworks: React, FastAPI
    Tools: Docker, Git

    Languages
    English - Fluent (TOEIC 950)
    French: Native

    Awards & Distinctions
    First Place - Example Hackathon
    2026
    - Built a working prototype in 24 hours.

    Certifications
    AWS Certified Cloud Practitioner
    Issuer: Amazon Web Services
    Issued: 2026
    Credential ID: ABC-123
    """

    result = parse_cv_text(cv_text)

    assert result.personal_info.full_name == "Jane Doe"
    assert result.personal_info.email == "jane@example.com"
    assert result.headline == "Software Engineering Graduate"
    assert result.summary == (
        "Software engineering graduate building reliable React and FastAPI products."
    )
    assert [item.company for item in result.experience] == [
        "Example Labs",
        "Startup Studio",
    ]
    assert result.experience[0].dates.end_date == "Present"
    assert [item.institution for item in result.education] == [
        "Example University",
        "Example College",
    ]
    assert result.projects[0].name == "AI Resume Checker"
    assert result.projects[0].dates.start_date == "March 2026"
    assert result.projects[0].dates.end_date is None
    assert result.projects[0].technologies == ["React", "FastAPI", "PostgreSQL"]
    assert [group.category for group in result.skill_groups] == [
        "Languages",
        "Frameworks",
        "Tools",
    ]
    assert result.languages[0].certification == "TOEIC"
    assert result.languages[0].score == "950"
    assert result.awards[0].title == "First Place"
    assert result.awards[0].organization == "Example Hackathon"
    assert result.certifications[0].name == "AWS Certified Cloud Practitioner"
    assert result.certifications[0].issuer == "Amazon Web Services"


def test_parse_cv_text_extracts_remaining_structured_sections() -> None:
    cv_text = """
    Jane Doe
    Software Engineering Graduate
    jane@example.com

    Experience
    Example Company
    Software Engineering Intern

    Education
    Example University
    Master of Engineering in Computer Science

    Projects
    AI Resume Checker
    CV analysis tool

    Skills
    Languages: Python, TypeScript
    Frameworks: React, FastAPI

    Languages
    English - Fluent
    French: Native

    Awards
    First Place - Example Hackathon
    2024

    Certifications
    AWS Certified Cloud Practitioner
    Issuer: Amazon Web Services
    """

    result = parse_cv_text(cv_text)

    assert len(result.experience) == 1
    assert result.experience[0].company == "Example Company"
    assert result.experience[0].job_title == "Software Engineering Intern"
    assert len(result.education) == 1
    assert result.education[0].institution == "Example University"
    assert result.education[0].degree == "Master of Engineering in Computer Science"
    assert len(result.projects) == 1
    assert result.projects[0].name == "AI Resume Checker"
    assert result.projects[0].subtitle == "CV analysis tool"
    assert [group.category for group in result.skill_groups] == [
        "Languages",
        "Frameworks",
    ]
    assert [language.language for language in result.languages] == [
        "English",
        "French",
    ]
    assert len(result.awards) == 1
    assert result.awards[0].title == "First Place"
    assert result.awards[0].organization == "Example Hackathon"
    assert len(result.certifications) == 1
    assert result.certifications[0].name == "AWS Certified Cloud Practitioner"
    assert result.certifications[0].issuer == "Amazon Web Services"


def test_singular_project_keeps_maya_project_out_of_experience() -> None:
    text = """MAYA PERERA
Junior Full-Stack Developer
Paris, France
maya.perera@example.com

SUMMARY
Junior developer with a software engineering degree and six months
of internship experience building web applications.

EXPERIENCE
Full-Stack Developer Intern | SupportFlow | February–July 2026
- Developed React and TypeScript interfaces for a customer support platform.
- Built and maintained Python FastAPI REST endpoints.
- Designed PostgreSQL queries and database migrations.
- Reduced a slow endpoint's response time from 2.4 seconds to 0.9 seconds.
- Added pytest API tests and React Testing Library component tests.
- Investigated bugs with designers and a product manager.
- Used Git branches and pull requests for code reviews.

PROJECT
Support Assistant | September–November 2026
- Built a React frontend and FastAPI backend.
- Integrated an LLM API to draft support responses.
- Containerised the application with Docker.
- Configured automated tests using GitHub Actions.

EDUCATION
Software Engineering Degree | 2026

SKILLS
React, TypeScript, Python, FastAPI, PostgreSQL, SQL, REST APIs,
Git, pytest, Docker, GitHub Actions

LANGUAGES
English C1
French B2"""
    assert detect_section("PROJECT") == "projects"
    assert detect_section("Projects") == "projects"
    cv = parse_cv_text(text)
    assert len(cv.experience) == 1
    assert cv.experience[0].job_title == "Full-Stack Developer Intern"
    assert len(cv.experience[0].bullets) == 7
    assert len(cv.projects) == 1
    assert cv.projects[0].name == "Support Assistant"
    assert len(cv.projects[0].bullets) == 4
    assert cv.projects[0].dates.start_date == "September 2026"
    assert cv.projects[0].dates.end_date == "November 2026"
    assert len(cv.skill_groups) == 1
    assert cv.skill_groups[0].skills == [
        "React",
        "TypeScript",
        "Python",
        "FastAPI",
        "PostgreSQL",
        "SQL",
        "REST APIs",
        "Git",
        "pytest",
        "Docker",
        "GitHub Actions",
    ]
    assert len(cv.education) == 1
    assert "Software Engineering Degree" in cv.education[0].degree
    assert cv.summary and cv.summary.startswith("Junior developer")
    assert len(cv.languages) == 2


def test_leo_dates_and_lowercase_location_are_not_part_of_company() -> None:
    text = """LEO MARTIN
Junior Frontend Developer
Paris, France

SUMMARY
Frontend developer with four months of internship experience.

EXPERIENCE
Frontend Developer Intern | WebStudio | March–June 2026 | paris,France
- Built React and TypeScript interfaces for an appointment booking website.
- Integrated existing REST APIs.
- Fixed responsive layout issues and browser compatibility bugs.
- Used Git and participated in code reviews.

PROJECT
Booking Dashboard | 2026
- Developed a React dashboard with a Node.js and Express backend.
- Stored booking data in MongoDB.
- Added basic Jest unit tests.

EDUCATION
Bachelor's Degree in Computer Science | 2026

SKILLS
React, TypeScript, JavaScript, Node.js, Express, MongoDB, Git, Jest

LANGUAGES
English B2
French native"""
    cv = parse_cv_text(text)
    assert len(cv.experience) == 1
    experience = cv.experience[0]
    assert experience.job_title == "Frontend Developer Intern"
    assert experience.company == "WebStudio"
    assert experience.location == "paris, France"
    assert experience.dates.start_date == "March 2026"
    assert experience.dates.end_date == "June 2026"
    assert len(experience.bullets) == 4
    assert len(cv.projects) == 1
    assert cv.projects[0].name == "Booking Dashboard"
    assert cv.projects[0].dates.start_date == "2026"
    assert len(cv.projects[0].bullets) == 3
    assert len(cv.education) == 1
    assert len(cv.skill_groups[0].skills) == 8
    assert len(cv.languages) == 2


def test_experience_full_year_dates_on_combined_header() -> None:
    cv = parse_cv_text(
        "EXPERIENCE\nDeveloper | WebStudio | March 2025 – June 2026 | Paris, France\n"
        "- Built interfaces."
    )
    assert cv.experience[0].company == "WebStudio"
    assert cv.experience[0].location == "Paris, France"
    assert cv.experience[0].dates.start_date == "March 2025"
    assert cv.experience[0].dates.end_date == "June 2026"


def test_education_year_and_location_do_not_become_institution() -> None:
    result = parse_cv_text(
        "EDUCATION\nBachelor's Degree in Computer Science | 2026 | paris, france"
    )
    assert len(result.education) == 1
    item = result.education[0]
    assert item.degree == "Bachelor's Degree in Computer Science"
    assert item.institution == ""
    assert item.field_of_study == "Computer Science"
    assert item.location == "paris, france"
    assert item.dates.start_date == "2026"
    assert item.dates.end_date is None
    assert item.description is None


def test_education_inline_institution_dates_and_location() -> None:
    result = parse_cv_text(
        "EDUCATION\nBachelor of Computer Science | Example University | "
        "2023–2026 | paris,France\n- Coursework in algorithms."
    )
    item = result.education[0]
    assert item.institution == "Example University"
    assert item.dates.start_date == "2023"
    assert item.dates.end_date == "2026"
    assert item.location == "paris, France"
    assert item.description is None
    assert item.details == ["Coursework in algorithms."]


def test_degree_only_entries_keep_metadata_and_separate_degrees() -> None:
    result = parse_cv_text(
        "EDUCATION\nBachelor of Science | 2024\nMaster of Computer Science | 2026"
    )
    assert len(result.education) == 2
    assert [item.institution for item in result.education] == ["", ""]
    assert [item.dates.start_date for item in result.education] == ["2024", "2026"]


def test_supipi_education_awards_and_multiline_languages_stay_separate() -> None:
    text = """SUPIPI AMARAJEEVA
Engineering Graduate/ UI, Frontend Development Apprenticeship
Paris, France
SUMMARY
Engineering graduate and incoming MSc International Marketing student at ISC Paris.
EDUCATION
ISC Paris
MSc International Marketing
Admitted to fast-track MSc programme
Paris, France · February 2027 – September 2027
ESIGELEC
Digital Service Engineering
Engineering Degree
Rouen, France · 2022 – 2026
CERTIFICATES & AWARDS
Med’ing Hackathon, 3rd Place
September 2024
• Built a speech-to-text solution with Python and Docker, achieving a 97.4% F1 score.
LANGUAGES
English
B2 (TOEIC 915/990)
French
B2 (TCF 435/699)"""
    cv = parse_cv_text(text)
    assert len(cv.education) == 2
    first, second = cv.education
    assert first.institution == "ISC Paris"
    assert first.degree == "MSc International Marketing"
    assert first.description == "Admitted to fast-track MSc programme"
    assert first.location == "Paris, France"
    assert first.dates.start_date == "February 2027"
    assert first.dates.end_date == "September 2027"
    assert second.institution == "ESIGELEC"
    assert second.degree == "Digital Service Engineering"
    assert second.description == "Engineering Degree"
    assert second.location == "Rouen, France"
    assert second.dates.start_date == "2022"
    assert second.dates.end_date == "2026"
    assert len(cv.awards) == 1
    assert "Hackathon" in cv.awards[0].title
    assert cv.awards[0].organization is None
    assert cv.awards[0].date == "2024"
    assert len(cv.awards[0].bullets) == 1
    assert cv.certifications == []
    assert len(cv.languages) == 2
    assert [
        (item.language, item.proficiency, item.certification, item.score)
        for item in cv.languages
    ] == [
        ("English", "B2", "TOEIC", "915/990"),
        ("French", "B2", "TCF", "435/699"),
    ]


def test_inline_language_levels_and_standalone_levels_are_not_language_names() -> None:
    cv = parse_cv_text("LANGUAGES\nB2\nEnglish C1\nFrench native\nSinhala\nNative")
    assert [(item.language, item.proficiency) for item in cv.languages] == [
        ("English", "C1"),
        ("French", "native"),
        ("Sinhala", "Native"),
    ]


def test_mixed_credential_heading_splits_awards_and_certifications() -> None:
    cv = parse_cv_text(
        "EDUCATION\nExample University\nBachelor of Science\n2022–2026\n"
        "CERTIFICATES & AWARDS\nPython Developer Certificate\nSeptember 2024\n"
        "Med’ing Hackathon, 3rd Place\nOctober 2024\n- Built a prototype."
    )
    assert len(cv.education) == 1
    assert len(cv.certifications) == 1
    assert cv.certifications[0].name == "Python Developer Certificate"
    assert cv.certifications[0].issuer is None
    assert len(cv.awards) == 1
    assert "Hackathon" in cv.awards[0].title

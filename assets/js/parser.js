/**
 * Mini LMS - Advanced XML DOCX Question Parser & OMML-to-LaTeX Compiler (Classic Script)
 */

class DocxParser {
  /**
   * Parse a DOCX file using JSZip and custom XML parsing
   */
  static async parseDocx(arrayBuffer, filename = 'Exam') {
    if (typeof JSZip === 'undefined') {
      throw new Error('JSZip library is not loaded. Please ensure JSZip CDN script is active.');
    }

    const zip = await JSZip.loadAsync(arrayBuffer);
    
    // 1. Read Relationships to resolve image embed IDs (rId -> image filepath)
    const relsMap = {};
    try {
      const relsXmlText = await zip.file('word/_rels/document.xml.rels').async('text');
      const parser = new DOMParser();
      const relsDoc = parser.parseFromString(relsXmlText, 'text/xml');
      const rels = Array.from(relsDoc.getElementsByTagName('Relationship'));
      rels.forEach(rel => {
        const id = rel.getAttribute('Id');
        const target = rel.getAttribute('Target');
        const type = rel.getAttribute('Type');
        if (type.includes('image')) {
          // Rel targets usually point to "media/image1.png"
          // We normalize it to "word/media/image1.png" to load from ZIP
          relsMap[id] = target.startsWith('word/') ? target : `word/${target}`;
        }
      });
    } catch (e) {
      console.warn('Could not parse document relationships:', e);
    }

    // 2. Read main Document XML
    const docXmlText = await zip.file('word/document.xml').async('text');
    const parser = new DOMParser();
    const doc = parser.parseFromString(docXmlText, 'text/xml');
    
    const paragraphs = Array.from(doc.getElementsByTagNameNS('http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'p') || doc.getElementsByTagName('w:p'));
    const parsedParagraphs = [];

    // 3. Process each paragraph
    for (let p of paragraphs) {
      let pText = '';
      let pImageBase64 = '';

      // Traverse children of the paragraph (runs and math equations)
      const children = Array.from(p.childNodes);
      for (let child of children) {
        const localName = child.localName || child.tagName;
        
        // Handle Office Math Block
        if (localName === 'oMath' || localName === 'oMathPara') {
          const latex = this.ommlToLatex(child);
          if (latex.trim()) {
            pText += ` $${latex.trim()}$ `;
          }
        } 
        // Handle Regular Text Run
        else if (localName === 'r') {
          // Extract text
          const tTags = child.getElementsByTagNameNS('http://schemas.openxmlformats.org/wordprocessingml/2006/main', 't') || child.getElementsByTagName('w:t');
          for (let t of Array.from(tTags)) {
            pText += t.textContent;
          }

          // Check if there is an image inside drawing or object
          const blips = child.getElementsByTagNameNS('*', 'blip');
          for (let blip of Array.from(blips)) {
            const embedId = blip.getAttribute('r:embed') || blip.getAttribute('embed') || blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
            if (embedId && relsMap[embedId]) {
              const imgPath = relsMap[embedId];
              try {
                const imgFile = zip.file(imgPath);
                if (imgFile) {
                  const base64 = await imgFile.async('base64');
                  const ext = imgPath.split('.').pop().toLowerCase();
                  pImageBase64 = `data:image/${ext === 'wmf' ? 'x-wmf' : ext};base64,${base64}`;
                }
              } catch (err) {
                console.error('Failed unzipping image file:', imgPath, err);
              }
            }
          }
        }
      }

      parsedParagraphs.push({
        text: pText.trim(),
        imageBase64: pImageBase64
      });
    }

    return this.compileQuestionsFromParagraphs(parsedParagraphs, filename);
  }

  /**
   * Recursive compiler converting Office Math Markup Language (OMML) to LaTeX
   */
  static ommlToLatex(node) {
    const localName = node.localName || node.tagName;
    if (!localName) return '';

    // Strip namespaces
    const tag = localName.replace(/^.*:/, '');

    switch (tag) {
      case 'oMath':
      case 'oMathPara':
      case 'e': // elements wrapper
      case 'num': // numerator
      case 'den': // denominator
      case 'deg': // degree of root
      case 'sup': // superscript val
      case 'sub': // subscript val
        let innerText = '';
        for (let child of node.childNodes) {
          innerText += this.ommlToLatex(child);
        }
        return innerText;

      case 'r': // run
        let rText = '';
        for (let child of node.childNodes) {
          const childTag = (child.localName || child.tagName || '').replace(/^.*:/, '');
          if (childTag === 't') {
            rText += child.textContent;
          }
        }
        return rText;

      case 'f': // fraction
        const num = node.getElementsByTagNameNS('*', 'num')[0] || node.querySelector('num');
        const den = node.getElementsByTagNameNS('*', 'den')[0] || node.querySelector('den');
        const numL = num ? this.ommlToLatex(num) : '';
        const denL = den ? this.ommlToLatex(den) : '';
        return `\\frac{${numL}}{${denL}}`;

      case 'rad': // radical (root)
        const deg = node.getElementsByTagNameNS('*', 'deg')[0] || node.querySelector('deg');
        const e = node.getElementsByTagNameNS('*', 'e')[0] || node.querySelector('e');
        const degL = deg ? this.ommlToLatex(deg) : '';
        const eL = e ? this.ommlToLatex(e) : '';
        return degL ? `\\sqrt[${degL}]{${eL}}` : `\\sqrt{${eL}}`;

      case 'sSup': // superscript
        const baseSup = node.getElementsByTagNameNS('*', 'e')[0] || node.querySelector('e');
        const powerSup = node.getElementsByTagNameNS('*', 'sup')[0] || node.querySelector('sup');
        const baseSupL = baseSup ? this.ommlToLatex(baseSup) : '';
        const powerSupL = powerSup ? this.ommlToLatex(powerSup) : '';
        return `${baseSupL}^{${powerSupL}}`;

      case 'sSub': // subscript
        const baseSub = node.getElementsByTagNameNS('*', 'e')[0] || node.querySelector('e');
        const indexSub = node.getElementsByTagNameNS('*', 'sub')[0] || node.querySelector('sub');
        const baseSubL = baseSub ? this.ommlToLatex(baseSub) : '';
        const indexSubL = indexSub ? this.ommlToLatex(indexSub) : '';
        return `${baseSubL}_{${indexSubL}}`;

      case 'sSubSup': // sub-superscript combined
        const baseCombo = node.getElementsByTagNameNS('*', 'e')[0] || node.querySelector('e');
        const subCombo = node.getElementsByTagNameNS('*', 'sub')[0] || node.querySelector('sub');
        const supCombo = node.getElementsByTagNameNS('*', 'sup')[0] || node.querySelector('sup');
        const bL = baseCombo ? this.ommlToLatex(baseCombo) : '';
        const subL = subCombo ? this.ommlToLatex(subCombo) : '';
        const supL = supCombo ? this.ommlToLatex(supCombo) : '';
        return `${bL}_{${subL}}^{${supL}}`;

      default:
        let out = '';
        for (let child of node.childNodes) {
          out += this.ommlToLatex(child);
        }
        return out;
    }
  }

  /**
   * State-machine parsing structured paragraph objects into Questions
   */
  static compileQuestionsFromParagraphs(paragraphs, filename) {
    const questions = [];
    let currentQuestion = null;
    let examName = filename.replace(/\.[^/.]+$/, "");

    const questionNumRegex = /^\s*(?:ข้อที่|ข้อ|โจทย์ข้อที่|โจทย์ข้อ)\s*(\d+)/i;
    const choiceRegex = /^\s*([ก-งa-dA-D])[\.\s\:\)]+\s*(.*)/i;
    const answerRegex = /^\s*(?:เฉลย|คำตอบ|ตอบ)\s*([ก-งa-dA-D1-4])/i;
    const explanationRegex = /^\s*(?:คำอธิบาย|แสดงวิธีทำ|วิธีทำ|วิธีทำอย่างละเอียด|วิธีทำละเอียด|แนวคิดที่ใช้)/i;

    let parsingState = 'text';

    paragraphs.forEach(p => {
      const text = p.text.trim();
      const imageBase64 = p.imageBase64;

      if (!text && !imageBase64) return;

      // 1. Detect New Question
      const qMatch = text.match(questionNumRegex);
      if (qMatch) {
        if (currentQuestion) {
          questions.push(this.finalizeQuestion(currentQuestion));
        }

        currentQuestion = {
          number: parseInt(qMatch[1]),
          questionText: text.substring(qMatch[0].length).replace(/^[\.\s\:\)]+/, '').trim(),
          choices: [],
          correctAnswer: '',
          explanation: '',
          imageBase64: imageBase64,
          tags: ['Math', 'Imported']
        };
        parsingState = 'text';
        return;
      }

      if (!currentQuestion) return;

      // 2. Detect Choices
      const choiceMatch = text.match(choiceRegex);
      if (choiceMatch && parsingState !== 'explanation') {
        const choiceText = choiceMatch[2] || text.substring(2).trim();
        currentQuestion.choices.push(choiceText.trim());
        return;
      }

      // 3. Detect Correct Answer
      const ansMatch = text.match(answerRegex);
      if (ansMatch) {
        currentQuestion.correctAnswer = this.normalizeAnswer(ansMatch[1].trim());
        return;
      }

      // 4. Detect Explanation Switch
      const expMatch = text.match(explanationRegex);
      if (expMatch) {
        parsingState = 'explanation';
        const remaining = text.replace(explanationRegex, '').replace(/^[\s\:\-]+/, '').trim();
        if (remaining) {
          currentQuestion.explanation = remaining;
        }
        return;
      }

      // 5. Detect Difficulty Tag
      if (text.toLowerCase() === 'hard' || text.toLowerCase() === 'medium' || text.toLowerCase() === 'easy') {
        currentQuestion.tags.push(text.charAt(0).toUpperCase() + text.slice(1));
        return;
      }
      if (text.startsWith('ระดับความยาก')) {
        return;
      }

      // Append text
      if (parsingState === 'explanation') {
        currentQuestion.explanation += (currentQuestion.explanation ? '\n' : '') + text;
      } else {
        currentQuestion.questionText += (currentQuestion.questionText ? ' ' : '') + text;
      }

      if (imageBase64 && !currentQuestion.imageBase64) {
        currentQuestion.imageBase64 = imageBase64;
      }
    });

    if (currentQuestion) {
      questions.push(this.finalizeQuestion(currentQuestion));
    }

    return {
      examName,
      version: 'V1',
      questions
    };
  }

  /**
   * Finalize and normalize question values
   */
  static finalizeQuestion(q) {
    if (q.choices.length === 0) {
      q.tags.push('FillInTheBlank');
    } else {
      q.tags.push('MultipleChoice');
    }

    if (!q.correctAnswer && q.choices.length > 0) {
      q.correctAnswer = '0';
    }

    return q;
  }

  /**
   * Normalize answers
   */
  static normalizeAnswer(ans) {
    const map = {
      'ก': '0', 'ข': '1', 'ค': '2', 'ง': '3',
      'a': '0', 'b': '1', 'c': '2', 'd': '3',
      'A': '0', 'B': '1', 'C': '2', 'D': '3',
      '1': '0', '2': '1', '3': '2', '4': '3'
    };
    const key = ans.charAt(0);
    return map[key] !== undefined ? map[key] : ans;
  }
}
